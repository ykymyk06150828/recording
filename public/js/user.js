// -------------------------------------------------------------
// ユーザー用録画画面ロジック
// -------------------------------------------------------------

// DOM要素の取得
const loginSection = document.getElementById('login-section');
const recordingSection = document.getElementById('recording-section');
const loginForm = document.getElementById('login-form');
const employeeIdInput = document.getElementById('employee-id');
const loginError = document.getElementById('login-error');

const userInfo = document.getElementById('user-info');
const displayEmpId = document.getElementById('display-emp-id');
const logoutBtn = document.getElementById('logout-btn');

const statusBadge = document.getElementById('status-badge');
const recordingIndicator = document.getElementById('recording-indicator');
const previewVideo = document.getElementById('preview');
const cameraPlaceholder = document.getElementById('camera-placeholder');
const permissionBtn = document.getElementById('permission-btn');

const startBtn = document.getElementById('start-btn');
const stopBtn = document.getElementById('stop-btn');
const uploadStatus = document.getElementById('upload-status');
const statusText = document.getElementById('status-text');

// 共有リンク表示モーダル関連の要素
const shareModalOverlay = document.getElementById('share-modal-overlay');
const closeModalBtn = document.getElementById('close-modal-btn');
const modalLoadingContent = document.getElementById('modal-loading-content');
const modalSuccessContent = document.getElementById('modal-success-content');
const modalErrorContent = document.getElementById('modal-error-content');
const modalErrorText = document.getElementById('modal-error-text');

// 録画関連の変数
let mediaStream = null;
let mediaRecorder = null;
let recordedChunks = [];
let employeeId = null;

// タイマー関連の変数
const recordingTimer = document.getElementById('recording-timer');
let timerInterval = null;
let secondsElapsed = 0;

// アプリケーション起動時の初期化
document.addEventListener('DOMContentLoaded', () => {
  // すでにセッション情報があれば自動ログイン
  const savedEmpId = localStorage.getItem('employeeId');
  if (savedEmpId) {
    login(savedEmpId);
  }
});

// ログインフォーム送信時の処理
loginForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const empIdVal = employeeIdInput.value.trim();
  
  // 社員番号バリデーション
  const empIdNum = parseInt(empIdVal, 10);
  if (isNaN(empIdNum) || empIdNum < 1 || empIdNum > 9999) {
    loginError.classList.remove('hidden');
    return;
  }
  
  loginError.classList.add('hidden');
  localStorage.setItem('employeeId', empIdVal);
  login(empIdVal);
});

// ログアウト処理
logoutBtn.addEventListener('click', () => {
  stopCamera();
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  localStorage.removeItem('employeeId');
  employeeId = null;
  
  userInfo.classList.add('hidden');
  recordingSection.classList.add('hidden');
  loginSection.classList.remove('hidden');
  
  if (shareModalOverlay) {
    shareModalOverlay.classList.add('hidden');
  }
  
  loginForm.reset();
});

// ログイン処理
function login(empId) {
  employeeId = empId;
  displayEmpId.textContent = empId;
  
  loginSection.classList.add('hidden');
  userInfo.classList.remove('hidden');
  recordingSection.classList.remove('hidden');
  
  // ログイン後にカメラ・マイクのセットアップ
  setupCamera();
}

// カメラとマイクのセットアップ
async function setupCamera() {
  updateStatus('warning', 'カメラの許可を待っています...');
  cameraPlaceholder.classList.remove('hidden');
  startBtn.disabled = true;
  
  try {
    // 既存のストリームがあれば停止
    stopCamera();
    
    // カメラ・マイクのストリーム取得
    mediaStream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 640 },
        height: { ideal: 360 },
        facingMode: 'user'
      },
      audio: true
    });
    
    // プレビュー表示
    previewVideo.srcObject = mediaStream;
    cameraPlaceholder.classList.add('hidden');
    
    updateStatus('success', '録画準備完了');
    startBtn.disabled = false;
  } catch (error) {
    console.error('Camera/Mic access error:', error);
    updateStatus('danger', 'カメラまたはマイクへのアクセスが拒否されました');
    cameraPlaceholder.classList.remove('hidden');
  }
}

// カメラのパーミッション再要求ボタン
permissionBtn.addEventListener('click', () => {
  setupCamera();
});

// カメラストリームの停止
function stopCamera() {
  if (mediaStream) {
    mediaStream.getTracks().forEach(track => track.stop());
    mediaStream = null;
  }
  previewVideo.srcObject = null;
}

// ステータス表示の更新
function updateStatus(type, message) {
  statusBadge.className = `badge badge-${type}`;
  statusBadge.textContent = message;
}

// 録画開始
startBtn.addEventListener('click', () => {
  if (!mediaStream) return;
  
  recordedChunks = [];
  
  // サポートされているMIMEタイプを検索
  const mimeTypes = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
    'video/mp4'
  ];
  let selectedMimeType = '';
  for (const mime of mimeTypes) {
    if (MediaRecorder.isTypeSupported(mime)) {
      selectedMimeType = mime;
      break;
    }
  }
  
  try {
    const options = {
      videoBitsPerSecond: 500000, // 500kbps (画質を抑えて容量を大幅に削減)
      audioBitsPerSecond: 64000   // 64kbps (オーディオ)
    };
    if (selectedMimeType) {
      options.mimeType = selectedMimeType;
    }
    mediaRecorder = new MediaRecorder(mediaStream, options);
  } catch (e) {
    console.error('Failed to create MediaRecorder:', e);
    // フォールバックでオプションなしで作成
    mediaRecorder = new MediaRecorder(mediaStream);
  }
  
  mediaRecorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      recordedChunks.push(event.data);
    }
  };
  
  mediaRecorder.onstop = () => {
    uploadVideo();
  };
  
  // 録画開始
  mediaRecorder.start(1000); // 1秒ごとにデータをチャンク保存
  
  // 経過時間タイマーの開始
  secondsElapsed = 0;
  recordingTimer.textContent = '00:00';
  if (timerInterval) clearInterval(timerInterval);
  timerInterval = setInterval(() => {
    secondsElapsed++;
    const mins = String(Math.floor(secondsElapsed / 60)).padStart(2, '0');
    const secs = String(secondsElapsed % 60).padStart(2, '0');
    recordingTimer.textContent = `${mins}:${secs}`;
  }, 1000);
  
  // UIの更新
  startBtn.disabled = true;
  stopBtn.disabled = false;
  recordingIndicator.classList.remove('hidden');
  updateStatus('danger', '録画中');
  uploadStatus.classList.add('hidden');
  if (shareModalOverlay) {
    shareModalOverlay.classList.add('hidden');
  }
});

// 録画終了
stopBtn.addEventListener('click', () => {
  if (!mediaRecorder || mediaRecorder.state === 'inactive') return;
  
  mediaRecorder.stop();
  
  // タイマーの停止
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  
  // UIの更新
  stopBtn.disabled = true;
  recordingIndicator.classList.add('hidden');
  updateStatus('warning', '処理中...');
});

// 動画ファイルのアップロード
async function uploadVideo() {
  updateStatus('warning', 'アップロード準備中...');
  uploadStatus.classList.remove('hidden');
  statusText.textContent = '動画ファイルを準備しています...';
  
  // モーダルを開いてローディング表示にする
  if (shareModalOverlay) {
    shareModalOverlay.classList.remove('hidden');
    modalLoadingContent.classList.remove('hidden');
    modalSuccessContent.classList.add('hidden');
    modalErrorContent.classList.add('hidden');
  }
  
  // Blobの作成
  const mimeType = mediaRecorder.mimeType || 'video/webm';
  const videoBlob = new Blob(recordedChunks, { type: mimeType });
  
  // 送信用 FormData の準備
  const formData = new FormData();
  formData.append('employeeId', employeeId);
  
  // ファイル拡張子をMIMEタイプから推定
  let extension = 'webm';
  if (mimeType.includes('mp4')) {
    extension = 'mp4';
  }
  
  formData.append('video', videoBlob, `video.${extension}`);
  
  try {
    statusText.textContent = 'サーバーにアップロードしています...';
    
    const response = await fetch('/api/upload', {
      method: 'POST',
      body: formData
    });
    
    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.error || 'Upload failed');
    }
    
    const result = await response.json();
    console.log('Upload success:', result);
    
    // アップロード成功UI
    statusText.textContent = 'アップロードが完了しました！';
    updateStatus('success', 'アップロード完了');

    // 共有リンクの表示
    const shareLinkUrl = document.getElementById('share-link-url');
    if (shareLinkUrl) {
      const fullUrl = window.location.origin + result.filePath;
      shareLinkUrl.href = fullUrl;
      shareLinkUrl.textContent = fullUrl;
    }
    
    if (shareModalOverlay) {
      modalLoadingContent.classList.add('hidden');
      modalSuccessContent.classList.remove('hidden');
    }
    
    // 3秒後にステータス表示を元に戻す
    setTimeout(() => {
      uploadStatus.classList.add('hidden');
      startBtn.disabled = false;
      updateStatus('success', '録画準備完了');
    }, 3000);
    
  } catch (error) {
    console.error('Upload error:', error);
    statusText.textContent = `エラー: ${error.message}`;
    updateStatus('danger', 'アップロード失敗');
    startBtn.disabled = false;
    
    // モーダルにエラーを表示
    if (shareModalOverlay) {
      modalLoadingContent.classList.add('hidden');
      if (modalErrorText) {
        modalErrorText.textContent = `保存に失敗しました: ${error.message}`;
      }
      modalErrorContent.classList.remove('hidden');
    }
  }
}

// コピーボタンのクリックイベント処理
const copyLinkBtn = document.getElementById('copy-link-btn');
if (copyLinkBtn) {
  copyLinkBtn.addEventListener('click', async () => {
    const shareLinkUrl = document.getElementById('share-link-url');
    if (!shareLinkUrl) return;
    try {
      await navigator.clipboard.writeText(shareLinkUrl.href);
      const originalText = copyLinkBtn.textContent;
      copyLinkBtn.textContent = 'コピー完了!';
      copyLinkBtn.style.backgroundColor = 'var(--color-success)';
      copyLinkBtn.style.borderColor = 'var(--color-success)';
      copyLinkBtn.style.color = '#ffffff';
      setTimeout(() => {
        copyLinkBtn.textContent = originalText;
        copyLinkBtn.style.backgroundColor = '';
        copyLinkBtn.style.borderColor = '';
        copyLinkBtn.style.color = '';
      }, 1500);
    } catch (err) {
      console.error('Failed to copy link:', err);
    }
  });
}

// モーダルの閉じるボタンと背景クリック処理
if (closeModalBtn) {
  closeModalBtn.addEventListener('click', () => {
    if (shareModalOverlay) {
      shareModalOverlay.classList.add('hidden');
    }
  });
}

if (shareModalOverlay) {
  shareModalOverlay.addEventListener('click', (e) => {
    if (e.target === shareModalOverlay) {
      shareModalOverlay.classList.add('hidden');
    }
  });
}
