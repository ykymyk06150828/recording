// -------------------------------------------------------------
// 管理者画面ロジック
// -------------------------------------------------------------

// グローバルクライアントエラーハンドラー
window.addEventListener('error', (event) => {
  const errorMsg = `Client Error: ${event.message} at ${event.filename}:${event.lineno}:${event.colno}`;
  console.error(errorMsg);
  fetch('/api/client-error', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ error: errorMsg, stack: event.error ? event.error.stack : '' })
  }).catch(err => console.error('Failed to log client error:', err));
  
  const errDiv = document.createElement('div');
  errDiv.style.position = 'fixed';
  errDiv.style.top = '0';
  errDiv.style.left = '0';
  errDiv.style.width = '100%';
  errDiv.style.backgroundColor = '#fecaca';
  errDiv.style.color = '#991b1b';
  errDiv.style.padding = '15px';
  errDiv.style.zIndex = '99999';
  errDiv.style.borderBottom = '2px solid #ef4444';
  errDiv.style.fontFamily = 'monospace';
  errDiv.textContent = errorMsg + (event.error ? '\n' + event.error.stack : '');
  document.body.appendChild(errDiv);
});

// DOM要素の取得
const loadingIndicator = document.getElementById('loading-indicator');
const noDataMsg = document.getElementById('no-data-msg');
const employeeListContainer = document.getElementById('employee-list-container');

// Search elements
const searchEmpId = document.getElementById('search-emp-id');
const searchName = document.getElementById('search-name');
const searchDept = document.getElementById('search-dept');
const searchJoinMonth = document.getElementById('search-join-month');

// Storage elements
const storageText = document.getElementById('storage-text');
const storageProgress = document.getElementById('storage-progress');

// Bulk delete elements
const selectAllCheckbox = document.getElementById('select-all-checkbox');
const selectedCount = document.getElementById('selected-count');
const bulkDeleteBtn = document.getElementById('bulk-delete-btn');

const playerPlaceholder = document.getElementById('player-placeholder');
const playerCard = document.getElementById('player-card');
const mainPlayer = document.getElementById('main-player');
const currentTitle = document.getElementById('current-title');
const currentMeta = document.getElementById('current-meta');

// Global databases
let employeesData = {};
let parsedEmployees = [];

// 初期表示処理
document.addEventListener('DOMContentLoaded', async () => {
  // 1. 社員データベースの取得
  await fetchEmployees();

  // 2. ストレージ情報の取得
  await fetchStorageInfo();
  
  // 3. パス名から社員番号（1〜4桁の数字）を抽出 (例: /admin/2083)
  const pathMatch = window.location.pathname.match(/^\/admin\/(\d{1,4})$/);
  const targetEmpId = pathMatch ? pathMatch[1] : null;
  
  // 4. 動画リストの取得と描画
  fetchVideos(targetEmpId);

  // 5. 検索リスナーの設定
  setupSearchListeners();

  // 6. 一括削除リスナーの設定
  setupBulkDeleteListeners();

  // 7. 社員追加モーダルのイベントリスナー設定
  setupImportModalListeners();
});

// 社員データベースの取得
async function fetchEmployees() {
  try {
    const response = await fetch('/api/employees');
    if (response.ok) {
      employeesData = await response.json();
      populateFilterOptions(employeesData);
    }
  } catch (error) {
    console.error('Failed to fetch employees database:', error);
  }
}

// 検索フィルター用入社時期オプションの構築
function populateFilterOptions(employees) {
  const joinMonths = new Set();
  Object.values(employees).forEach(emp => {
    if (emp.joinMonth) {
      joinMonths.add(emp.joinMonth);
    }
  });
  
  searchJoinMonth.innerHTML = '<option value="">すべての入社時期</option>';
  
  Array.from(joinMonths).sort().forEach(month => {
    let formatted = month;
    if (month.length === 6) {
      formatted = `${month.slice(0, 4)}年${month.slice(4)}月`;
    }
    const opt = document.createElement('option');
    opt.value = month;
    opt.textContent = formatted;
    searchJoinMonth.appendChild(opt);
  });
}

// ストレージ情報の取得
async function fetchStorageInfo() {
  try {
    const response = await fetch('/api/storage-info');
    if (response.ok) {
      const storage = await response.json();
      storageText.textContent = `${storage.usedGB}GB/${storage.totalGB}GB使用中`;
      
      const percent = storage.totalGB > 0 ? (storage.usedGB / storage.totalGB) * 100 : 0;
      storageProgress.style.width = `${percent}%`;
      
      // 使用率に応じたバー色変更
      if (percent > 90) {
        storageProgress.style.backgroundColor = 'var(--color-danger)';
      } else if (percent > 75) {
        storageProgress.style.backgroundColor = 'var(--color-warning)';
      } else {
        storageProgress.style.backgroundColor = 'var(--color-primary)';
      }
    } else {
      storageText.textContent = 'ストレージ: 情報取得失敗';
    }
  } catch (error) {
    console.error('Failed to fetch storage info:', error);
    storageText.textContent = 'ストレージ: 情報取得エラー';
  }
}

// 検索イベントリスナーの設定
function setupSearchListeners() {
  const inputs = [searchEmpId, searchName];
  const selects = [searchDept, searchJoinMonth];

  inputs.forEach(input => {
    input.addEventListener('input', filterEmployeeList);
  });

  selects.forEach(select => {
    select.addEventListener('change', filterEmployeeList);
  });
}

// 複数条件（社員番号、氏名、職種、入社時期）によるリアルタイムフィルタリング
function filterEmployeeList() {
  const empIdVal = searchEmpId.value.trim().toLowerCase();
  const nameVal = searchName.value.trim().toLowerCase();
  const deptVal = searchDept.value;
  const joinMonthVal = searchJoinMonth.value;

  const groups = document.querySelectorAll('.employee-group');
  
  groups.forEach(group => {
    const empId = group.getAttribute('data-employee-id');
    const empInfo = employeesData[empId] || { name: `社員 ${empId}`, furigana: '', dept: '', joinMonth: '' };

    const matchesEmpId = empId.toLowerCase().includes(empIdVal);
    const matchesName = empInfo.name.toLowerCase().includes(nameVal) || 
                        empInfo.furigana.toLowerCase().includes(nameVal);
    const matchesDept = deptVal === '' || empInfo.dept === deptVal;
    const matchesJoinMonth = joinMonthVal === '' || empInfo.joinMonth === joinMonthVal;

    if (matchesEmpId && matchesName && matchesDept && matchesJoinMonth) {
      group.classList.remove('hidden');
      group.classList.add('open'); // Automatically expand matched group to show videos
    } else {
      group.classList.add('hidden');
    }
  });

  updateBulkDeleteStatus();
}

// 一括削除イベントリスナーの設定
function setupBulkDeleteListeners() {
  // 全選択チェックボックスのトグル
  selectAllCheckbox.addEventListener('change', () => {
    const isChecked = selectAllCheckbox.checked;
    
    // 現在表示されている（隠されていない）社員グループ配下の動画チェックボックスのみ選択
    const visibleCheckboxes = [];
    document.querySelectorAll('.employee-group').forEach(group => {
      if (!group.classList.contains('hidden')) {
        group.querySelectorAll('.video-select-checkbox').forEach(cb => {
          visibleCheckboxes.push(cb);
        });
      }
    });

    visibleCheckboxes.forEach(cb => {
      cb.checked = isChecked;
    });

    updateBulkDeleteStatus();
  });

  // 一括削除処理実行
  bulkDeleteBtn.addEventListener('click', async () => {
    const checkedBoxes = document.querySelectorAll('.video-select-checkbox:checked');
    const count = checkedBoxes.length;
    if (count === 0) return;

    const confirmDelete = confirm(`選択した ${count} 件の動画を一括削除してもよろしいですか？`);
    if (!confirmDelete) return;

    const videosToDelete = [];
    checkedBoxes.forEach(cb => {
      videosToDelete.push({
        employeeId: cb.getAttribute('data-employee-id'),
        filename: cb.getAttribute('data-filename')
      });
    });

    try {
      loadingIndicator.classList.remove('hidden');
      const response = await fetch('/api/videos/bulk-delete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ videos: videosToDelete })
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || '一括削除に失敗しました');
      }

      const result = await response.json();
      alert(`動画の一括削除が完了しました（成功: ${result.results.success.length}件, 失敗: ${result.results.failed.length}件）`);

      // 現在再生中の動画が削除された場合はプレイヤーを閉じる
      const currentPlayingVideo = mainPlayer.src;
      let playingWasDeleted = false;
      videosToDelete.forEach(v => {
        if (currentPlayingVideo && currentPlayingVideo.includes(`/uploads/${v.employeeId}/${v.filename}`)) {
          playingWasDeleted = true;
        }
      });

      if (playingWasDeleted) {
        mainPlayer.pause();
        mainPlayer.src = '';
        playerPlaceholder.classList.remove('hidden');
        playerCard.classList.add('hidden');
      }

      // 情報の再取得・再描画
      await fetchStorageInfo();
      fetchVideos();
    } catch (err) {
      console.error('Bulk delete error:', err);
      alert(err.message);
    } finally {
      loadingIndicator.classList.add('hidden');
    }
  });
}

// 一括削除ボタンと選択件数表示のステータス更新
function updateBulkDeleteStatus() {
  const visibleCheckboxes = [];
  const checkedCheckboxes = [];

  document.querySelectorAll('.employee-group').forEach(group => {
    if (!group.classList.contains('hidden')) {
      group.querySelectorAll('.video-select-checkbox').forEach(cb => {
        visibleCheckboxes.push(cb);
        if (cb.checked) {
          checkedCheckboxes.push(cb);
        }
      });
    }
  });

  const count = checkedCheckboxes.length;
  selectedCount.textContent = `選択中: ${count}件`;
  bulkDeleteBtn.disabled = count === 0;

  // 全選択チェックボックスの同期
  if (visibleCheckboxes.length > 0 && checkedCheckboxes.length === visibleCheckboxes.length) {
    selectAllCheckbox.checked = true;
    selectAllCheckbox.indeterminate = false;
  } else if (checkedCheckboxes.length > 0) {
    selectAllCheckbox.checked = false;
    selectAllCheckbox.indeterminate = true;
  } else {
    selectAllCheckbox.checked = false;
    selectAllCheckbox.indeterminate = false;
  }
}

// ルビ表示用のHTMLコード生成
function getRubyNameHtml(name, furigana) {
  if (!furigana) return name;
  
  const nameParts = name.split(/[\s　]+/);
  const furiParts = furigana.split(/[\s　]+/);
  
  if (nameParts.length === furiParts.length) {
    return nameParts.map((part, index) => `<ruby>${part}<rt>${furiParts[index]}</rt></ruby>`).join(' ');
  }
  return `<ruby>${name}<rt>${furigana}</rt></ruby>`;
}

// 動画リストをサーバーから取得
async function fetchVideos(targetEmpId = null) {
  try {
    loadingIndicator.classList.remove('hidden');
    employeeListContainer.innerHTML = '';
    noDataMsg.classList.add('hidden');
    
    const response = await fetch('/api/videos');
    if (!response.ok) {
      throw new Error('Failed to fetch video list');
    }
    
    const data = await response.json();
    renderEmployeeList(data, targetEmpId);
  } catch (error) {
    console.error('Error fetching videos:', error);
    noDataMsg.textContent = 'データの取得に失敗しました。再読み込みしてください。';
    noDataMsg.classList.remove('hidden');
  } finally {
    loadingIndicator.classList.add('hidden');
  }
}

// 動画リストをレンダリング
function renderEmployeeList(data, targetEmpId = null) {
  const employeeIds = Object.keys(data).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
  
  if (employeeIds.length === 0) {
    noDataMsg.classList.remove('hidden');
    // 全選択チェックボックスの無効化
    selectAllCheckbox.checked = false;
    updateBulkDeleteStatus();
    return;
  }
  
  let targetGroupDiv = null;
  let targetFirstVideoItem = null;
  
  employeeIds.forEach(empId => {
    const videoFiles = data[empId];
    
    // グループコンテナ
    const groupDiv = document.createElement('div');
    groupDiv.className = 'employee-group open'; // Open by default to make currently saved videos visible
    groupDiv.setAttribute('data-employee-id', empId);
    
    // ターゲットの社員番号と一致するかどうか
    const isTarget = targetEmpId && String(empId) === String(targetEmpId);
    if (isTarget) {
      targetGroupDiv = groupDiv;
    }
    
    // 社員詳細情報（データベースから取得）
    const empInfo = employeesData[empId] || { name: `社員 ${empId}`, furigana: '', dept: '', joinMonth: '' };
    const rubyNameHtml = getRubyNameHtml(empInfo.name, empInfo.furigana);
    
    // 職種と入社時期バッジ
    const deptBadgeHtml = empInfo.dept ? `<span class="emp-badge dept-badge-${empInfo.dept.toLowerCase()}">${empInfo.dept}</span>` : '';
    let formattedJoin = '';
    if (empInfo.joinMonth && empInfo.joinMonth.length === 6) {
      formattedJoin = `${empInfo.joinMonth.slice(2, 4)}/${empInfo.joinMonth.slice(4)}`; // 例: 26/04
    }
    const joinBadgeHtml = formattedJoin ? `<span class="emp-badge join-badge">${formattedJoin}</span>` : '';

    // ヘッダー
    const headerDiv = document.createElement('div');
    headerDiv.className = 'employee-header';
    headerDiv.innerHTML = `
      <div class="emp-header-left">
        <span class="emp-id"><strong>${empId}</strong></span>
        <span class="emp-name">${rubyNameHtml}</span>
        ${deptBadgeHtml}
        ${joinBadgeHtml}
      </div>
      <div class="emp-header-right">
        <span class="video-count">${videoFiles.length}件</span>
        <button class="copy-btn" title="この社員の動画リストのリンクをコピー">🔗</button>
      </div>
    `;
    
    // コピーボタンクリック時の処理 (管理者用個別リンク)
    const copyBtn = headerDiv.querySelector('.copy-btn');
    copyBtn.addEventListener('click', async (e) => {
      e.stopPropagation(); // アコーディオンの開閉を防ぐ
      const url = `${window.location.origin}/admin/${empId}`;
      try {
        await navigator.clipboard.writeText(url);
        
        // フィードバックテキストの表示
        const feedback = document.createElement('span');
        feedback.className = 'copy-feedback';
        feedback.textContent = 'コピー完了!';
        copyBtn.parentNode.appendChild(feedback);
        
        setTimeout(() => {
          feedback.remove();
        }, 1500);
      } catch (err) {
        console.error('Failed to copy link:', err);
      }
    });
    
    // リスト
    const listUl = document.createElement('ul');
    listUl.className = 'video-list';
    
    videoFiles.forEach((filename, index) => {
      const itemLi = document.createElement('li');
      itemLi.className = 'video-item';
      
      const readableName = formatFilename(filename);
      
      itemLi.innerHTML = `
        <div style="display: flex; align-items: center; gap: 8px;">
          <input type="checkbox" class="video-select-checkbox" data-employee-id="${empId}" data-filename="${filename}">
          <span class="video-icon">▶</span>
          <span>${readableName}</span>
        </div>
        <button class="delete-btn" title="動画を削除">🗑️</button>
      `;
      
      // チェックボックスクリックイベント
      const checkbox = itemLi.querySelector('.video-select-checkbox');
      checkbox.addEventListener('click', (e) => {
        e.stopPropagation(); // プレイヤーでの動画再生を防ぐ
        updateBulkDeleteStatus();
      });

      // リスト項目クリック（動画再生）
      itemLi.addEventListener('click', (e) => {
        e.stopPropagation();
        selectVideo(empId, filename, itemLi);
      });
      
      // 削除ボタンのクリックイベント
      const deleteBtn = itemLi.querySelector('.delete-btn');
      deleteBtn.addEventListener('click', async (e) => {
        e.stopPropagation(); // 動画再生を防ぐ
        
        const confirmDelete = confirm(`社員番号 ${empId} の動画「${readableName}」を削除してもよろしいですか？`);
        if (!confirmDelete) return;
        
        try {
          const response = await fetch(`/api/videos/${empId}/${filename}`, {
            method: 'DELETE'
          });
          
          if (!response.ok) {
            const errData = await response.json();
            throw new Error(errData.error || '削除に失敗しました');
          }
          
          // 現在再生中の動画が削除された場合はプレイヤーを閉じる
          if (mainPlayer.src && mainPlayer.src.includes(`/uploads/${empId}/${filename}`)) {
            mainPlayer.pause();
            mainPlayer.src = '';
            playerPlaceholder.classList.remove('hidden');
            playerCard.classList.add('hidden');
          }
          
          // 再取得してリストを更新 (削除した社員のフォルダを開いた状態にする)
          await fetchStorageInfo();
          fetchVideos(empId);
        } catch (err) {
          console.error('Delete error:', err);
          alert(err.message);
        }
      });
      
      listUl.appendChild(itemLi);
      
      // ターゲット社員の最初の動画情報を記録
      if (isTarget && index === 0) {
        targetFirstVideoItem = { empId, filename, element: itemLi };
      }
    });
    
    // ヘッダークリックで開閉トグル
    headerDiv.addEventListener('click', () => {
      groupDiv.classList.toggle('open');
    });
    
    groupDiv.appendChild(headerDiv);
    groupDiv.appendChild(listUl);
    employeeListContainer.appendChild(groupDiv);
  });
  
  // ターゲット社員がある場合はアコーディオンを自動で展開し、最初の動画を再生
  if (targetGroupDiv) {
    targetGroupDiv.classList.add('open');
    setTimeout(() => {
      targetGroupDiv.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      if (targetFirstVideoItem) {
        selectVideo(targetFirstVideoItem.empId, targetFirstVideoItem.filename, targetFirstVideoItem.element);
      }
    }, 150);
  }

  // 初期化：全選択チェックの解除と一括削除ボタンの状態を更新
  selectAllCheckbox.checked = false;
  selectAllCheckbox.indeterminate = false;
  updateBulkDeleteStatus();
}

// ファイル名を人間が読みやすい日時に変換する
function formatFilename(filename) {
  // webm を除外
  const base = filename.replace('.webm', '').replace('.mp4', '');
  // 形式: YYYY-MM-DD-HHmmss
  const parts = base.split('-');
  if (parts.length >= 4) {
    const dateStr = `${parts[0]}/${parts[1]}/${parts[2]}`;
    const timeStr = parts[3].replace(/(.{2})/g, '$1:').slice(0, -1); // 123456 -> 12:34:56
    return `${dateStr} ${timeStr}`;
  }
  return filename;
}

// 動画の選択・再生
function selectVideo(empId, filename, element) {
  // すべての動画のアクティブ状態を解除
  document.querySelectorAll('.video-item').forEach(el => {
    el.classList.remove('active');
  });
  
  // クリックした要素をアクティブに
  element.classList.add('active');
  
  // パスを解決
  const videoSrc = `/uploads/${empId}/${filename}`;
  
  // 再生時間の表示を初期化
  const durationDisplay = document.getElementById('current-duration');
  durationDisplay.textContent = '長さ: 読み込み中...';
  
  // プレイヤーにセット
  mainPlayer.src = videoSrc;
  
  // Chrome等の WebM Infinity duration バグの修正ハック
  // メタデータ読み込み時に duration が Infinity の場合、一時的に動画の最後へシークさせて認識させる
  mainPlayer.onloadedmetadata = () => {
    if (mainPlayer.duration === Infinity) {
      mainPlayer.currentTime = 1e101;
      mainPlayer.ontimeupdate = function() {
        this.ontimeupdate = null; // イベントを解除して無限ループを防ぐ
        this.currentTime = 0;
      };
    }
  };
  
  // Duration（動画の長さ）が変更または確定した時の処理
  mainPlayer.ondurationchange = () => {
    const duration = mainPlayer.duration;
    if (duration && duration !== Infinity && !isNaN(duration)) {
      const mins = Math.floor(duration / 60);
      const secs = Math.floor(duration % 60);
      durationDisplay.textContent = `長さ: ${mins}分${secs}秒`;
    }
  };
  
  // メタ情報の表示
  currentTitle.textContent = `社員番号: ${empId}`;
  currentMeta.textContent = `ファイル名: ${filename} (${formatFilename(filename)})`;
  
  // プレースホルダーを隠してプレイヤー表示
  playerPlaceholder.classList.add('hidden');
  playerCard.classList.remove('hidden');
  
  // 再生開始
  mainPlayer.play().catch(err => {
    console.warn('Auto-play failed, waiting for user interaction:', err);
  });
}

// 検索機能のイベントリスナーは setupSearchListeners に統合されました

// 社員情報追加（CSVインポート）関連のリスナー設定
function setupImportModalListeners() {
  const openBtn = document.getElementById('open-import-modal-btn');
  const closeBtn = document.getElementById('close-import-modal-btn');
  const cancelBtn = document.getElementById('cancel-import-btn');
  const modal = document.getElementById('import-modal-overlay');
  const dropZone = document.getElementById('drop-zone');
  const fileInput = document.getElementById('csv-file-input');
  const executeBtn = document.getElementById('execute-import-btn');

  if (!openBtn || !modal) return;

  // モーダル表示・非表示
  openBtn.addEventListener('click', showImportModal);
  closeBtn.addEventListener('click', hideImportModal);
  cancelBtn.addEventListener('click', hideImportModal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) hideImportModal();
  });

  // ドラッグ＆ドロップイベント
  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('dragover');
  });

  dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('dragover');
  });

  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
    if (e.dataTransfer.files.length > 0) {
      handleCsvFile(e.dataTransfer.files[0]);
    }
  });

  // クリックしてファイル選択
  dropZone.addEventListener('click', () => {
    fileInput.click();
  });

  fileInput.addEventListener('change', () => {
    if (fileInput.files.length > 0) {
      handleCsvFile(fileInput.files[0]);
    }
  });

  // インポート実行
  executeBtn.addEventListener('click', async () => {
    if (parsedEmployees.length === 0) return;
    try {
      executeBtn.disabled = true;
      executeBtn.textContent = 'インポート中...';

      const response = await fetch('/api/employees/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ employees: parsedEmployees })
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || 'インポートに失敗しました。');
      }

      const result = await response.json();
      alert(`社員情報のインポートが完了しました。（追加/更新: ${result.count} 名）`);

      // データの再取得と描画
      await fetchEmployees();
      fetchVideos();

      hideImportModal();
    } catch (err) {
      console.error('Import execute error:', err);
      alert(err.message);
    } finally {
      executeBtn.disabled = false;
      executeBtn.textContent = '追加を実行する';
    }
  });
}

// モーダル初期化と表示
function showImportModal() {
  const modal = document.getElementById('import-modal-overlay');
  const fileInput = document.getElementById('csv-file-input');
  const preview = document.getElementById('import-preview-container');
  const tableBody = document.getElementById('preview-table-body');
  const errorList = document.getElementById('import-error-list');
  const executeBtn = document.getElementById('execute-import-btn');

  parsedEmployees = [];
  if (fileInput) fileInput.value = '';
  if (tableBody) tableBody.innerHTML = '';
  if (errorList) {
    errorList.innerHTML = '';
    errorList.classList.add('hidden');
  }
  if (preview) preview.classList.add('hidden');
  if (executeBtn) executeBtn.disabled = true;

  modal.classList.remove('hidden');
}

// モーダル非表示
function hideImportModal() {
  const modal = document.getElementById('import-modal-overlay');
  modal.classList.add('hidden');
}

// ファイル読み込み処理
function handleCsvFile(file) {
  if (!file.name.endsWith('.csv')) {
    alert('CSVファイル（.csv）を選択してください。');
    return;
  }

  const reader = new FileReader();
  reader.onload = (e) => {
    const text = e.target.result;
    const { results, errors } = parseCSV(text);
    showImportPreview(results, errors);
  };
  reader.readAsText(file, 'utf-8');
}

// CSVパースおよびバリデーション
function parseCSV(text) {
  // UTF-8 BOMの除去
  if (text.startsWith('\ufeff')) {
    text = text.substring(1);
  }
  const lines = text.split(/\r?\n/);
  const results = [];
  const errors = [];
  const seenEmpIds = new Set();

  lines.forEach((line, index) => {
    const lineNum = index + 1;
    if (!line.trim()) return; // 空行スキップ

    // シンプルなカンマ分割（ダブルクォーテーションを考慮）
    const fields = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === ',' && !inQuotes) {
        fields.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    fields.push(current.trim());

    const cleanFields = fields.map(f => f.replace(/^"|"$/g, '').trim());

    // ヘッダー判定（1行目）
    if (index === 0) {
      const headers = ['社員番号', '氏名', 'ふりがな', '職種', '入社時期'];
      const isHeader = headers.some(h => cleanFields.includes(h));
      if (isHeader) {
        return; // ヘッダー行はデータとして処理せずスキップ
      }
    }

    if (cleanFields.length < 5) {
      errors.push(`行 ${lineNum}: カラム数が不足しています（5カラム必要です）`);
      return;
    }

    const [empId, name, furigana, dept, joinMonth] = cleanFields;

    // バリデーション
    const empIdNum = parseInt(empId, 10);
    if (isNaN(empIdNum) || empIdNum < 1 || empIdNum > 9999) {
      errors.push(`行 ${lineNum}: 社員番号は1〜9999の数値である必要があります (${empId})`);
      return;
    }

    const empIdStr = String(empIdNum);
    if (seenEmpIds.has(empIdStr)) {
      errors.push(`行 ${lineNum}: 重複した社員番号です (${empIdStr})`);
      return;
    }
    seenEmpIds.add(empIdStr);

    if (!name) {
      errors.push(`行 ${lineNum}: 氏名が空です`);
      return;
    }

    const validDepts = ['CL', 'FR', 'Java', 'ML', 'QA'];
    if (!validDepts.includes(dept)) {
      errors.push(`行 ${lineNum}: 職種は ${validDepts.join('/')} のいずれかである必要があります (${dept})`);
      return;
    }

    if (!joinMonth || !/^\d{6}$/.test(joinMonth)) {
      errors.push(`行 ${lineNum}: 入社時期は6桁の数字（例: 202604）である必要があります (${joinMonth})`);
      return;
    }

    results.push({
      employeeId: empIdStr,
      name,
      furigana,
      dept,
      joinMonth
    });
  });

  return { results, errors };
}

// インポート確認プレビュー表示
function showImportPreview(results, errors) {
  const container = document.getElementById('import-preview-container');
  const tableBody = document.getElementById('preview-table-body');
  const errorList = document.getElementById('import-error-list');
  const executeBtn = document.getElementById('execute-import-btn');

  if (!container || !tableBody || !errorList || !executeBtn) return;

  tableBody.innerHTML = '';
  errorList.innerHTML = '';

  parsedEmployees = results;

  // エラー表示
  if (errors.length > 0) {
    errorList.classList.remove('hidden');
    errors.forEach(err => {
      const div = document.createElement('div');
      div.textContent = `• ${err}`;
      errorList.appendChild(div);
    });
    executeBtn.disabled = true;
  } else {
    errorList.classList.add('hidden');
  }

  // プレビューテーブル作成
  if (results.length > 0) {
    results.forEach(emp => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong>${emp.employeeId}</strong></td>
        <td>${emp.name}</td>
        <td>${emp.furigana}</td>
        <td><span class="emp-badge dept-badge-${emp.dept.toLowerCase()}">${emp.dept}</span></td>
        <td>${emp.joinMonth.slice(0, 4)}/${emp.joinMonth.slice(4)}</td>
      `;
      tableBody.appendChild(tr);
    });

    if (errors.length === 0) {
      executeBtn.disabled = false;
    }
  } else {
    executeBtn.disabled = true;
  }

  container.classList.remove('hidden');
}
