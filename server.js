const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

// JSONとURLエンコードされたデータの解析
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// 社員データベースの読み込み
let employeesDatabase = {};
const employeesPath = path.join(__dirname, 'employees.json');
if (fs.existsSync(employeesPath)) {
  try {
    employeesDatabase = JSON.parse(fs.readFileSync(employeesPath, 'utf8'));
  } catch (error) {
    console.error('Failed to parse employees.json:', error);
  }
}

// アップロード先ディレクトリのベース
const UPLOADS_BASE_DIR = path.join(__dirname, 'public', 'uploads');

// アップロード用 Multer の設定（動的に保存先ディレクトリを切り替える）
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const employeeId = req.body.employeeId;
    
    // 社員番号のバリデーション (1-9999)
    const empIdNum = parseInt(employeeId, 10);
    if (isNaN(empIdNum) || empIdNum < 1 || empIdNum > 9999) {
      return cb(new Error('Invalid employee ID'));
    }

    const dir = path.join(UPLOADS_BASE_DIR, String(empIdNum));
    
    // ディレクトリが存在しない場合は作成
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    // 日本標準時（JST）の時刻でファイル名を生成する
    const now = new Date();
    const jstOffset = 9 * 60 * 60 * 1000; // JSTはUTC+9
    const jstTime = new Date(now.getTime() + jstOffset);
    const formattedDate = jstTime.toISOString()
      .replace(/T/, '-')
      .replace(/\..+/, '')
      .replace(/:/g, ''); // YYYY-MM-DD-HHmmss 形式
    cb(null, `${formattedDate}.webm`);
  }
});

const upload = multer({ 
  storage: storage,
  limits: {
    fileSize: 100 * 1024 * 1024 // 制限: 100MB
  }
});

// 静的ファイルの配信 (public ディレクトリ)
app.use(express.static(path.join(__dirname, 'public')));

// 管理者画面パスへのマッピング (/admin)
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin', 'index.html'));
});

// 社員番号直結パスのルーティング (例: /admin/2083 -> 管理者画面へ)
app.get(/^\/admin\/(\d{1,4})$/, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin', 'index.html'));
});

// 動画のアップロード API
app.post('/api/upload', upload.single('video'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No video file uploaded' });
  }
  
  res.status(200).json({
    message: 'Upload successful',
    filePath: `/uploads/${req.body.employeeId}/${req.file.filename}`
  });
});

// エラーハンドリング (Multer等)
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: err.message });
});

// 動画一覧取得 API (管理者用)
app.get('/api/videos', (req, res) => {
  if (!fs.existsSync(UPLOADS_BASE_DIR)) {
    return res.json({});
  }

  const result = {};
  
  try {
    const employeeDirs = fs.readdirSync(UPLOADS_BASE_DIR);
    
    employeeDirs.forEach(dirName => {
      const dirPath = path.join(UPLOADS_BASE_DIR, dirName);
      
      // ディレクトリのみを処理
      if (fs.statSync(dirPath).isDirectory()) {
        const files = fs.readdirSync(dirPath);
        // webmファイルのみフィルタリングし、ソート（最新順）
        const videoFiles = files
          .filter(file => file.endsWith('.webm'))
          .sort((a, b) => b.localeCompare(a));
          
        if (videoFiles.length > 0) {
          result[dirName] = videoFiles;
        }
      }
    });
    
    res.json(result);
  } catch (error) {
    console.error('Failed to read videos directory:', error);
    res.status(500).json({ error: 'Failed to retrieve videos' });
  }
});

// 動画の削除 API (管理者用)
app.delete('/api/videos/:employeeId/:filename', (req, res) => {
  const { employeeId, filename } = req.params;
  
  // 社員番号バリデーション
  const empIdNum = parseInt(employeeId, 10);
  if (isNaN(empIdNum) || empIdNum < 1 || empIdNum > 9999) {
    return res.status(400).json({ error: 'Invalid employee ID' });
  }
  
  // ファイル名のサニタイズ（ディレクトリトラバーサル防止）
  const safeFilename = path.basename(filename);
  if (safeFilename !== filename || (!safeFilename.endsWith('.webm') && !safeFilename.endsWith('.mp4'))) {
    return res.status(400).json({ error: 'Invalid filename' });
  }
  
  const filePath = path.join(UPLOADS_BASE_DIR, String(empIdNum), safeFilename);
  
  try {
    if (fs.existsSync(filePath)) {
      // ファイルの物理削除
      fs.unlinkSync(filePath);
      
      // 親ディレクトリが空になった場合は、ディレクトリも削除する
      const dirPath = path.dirname(filePath);
      const remainingFiles = fs.readdirSync(dirPath);
      if (remainingFiles.length === 0) {
        fs.rmdirSync(dirPath);
      }
      
      res.status(200).json({ message: 'Video deleted successfully' });
    } else {
      res.status(404).json({ error: 'Video file not found' });
    }
  } catch (error) {
    console.error('Delete file error:', error);
    res.status(500).json({ error: 'Failed to delete video file' });
  }
});

// 社員データ一覧取得 API
app.get('/api/employees', (req, res) => {
  res.json(employeesDatabase);
});

// ストレージ空き容量取得 API (管理者用)
app.get('/api/storage-info', (req, res) => {
  try {
    if (!fs.existsSync(UPLOADS_BASE_DIR)) {
      fs.mkdirSync(UPLOADS_BASE_DIR, { recursive: true });
    }
    const stats = fs.statfsSync(UPLOADS_BASE_DIR);
    const totalBytes = stats.blocks * stats.bsize;
    const availBytes = stats.bavail * stats.bsize;
    const usedBytes = totalBytes - availBytes;

    res.json({
      totalGB: (totalBytes / (1024 * 1024 * 1024)).toFixed(1),
      usedGB: (usedBytes / (1024 * 1024 * 1024)).toFixed(1),
      freeGB: (availBytes / (1024 * 1024 * 1024)).toFixed(1)
    });
  } catch (error) {
    console.error('Failed to get storage info:', error);
    res.status(500).json({ error: 'Failed to retrieve storage info' });
  }
});

// 動画の一括削除 API (管理者用)
app.post('/api/videos/bulk-delete', (req, res) => {
  const { videos } = req.body;
  if (!Array.isArray(videos)) {
    return res.status(400).json({ error: 'Invalid videos array' });
  }

  const results = { success: [], failed: [] };

  videos.forEach(({ employeeId, filename }) => {
    // 社員番号バリデーション
    const empIdNum = parseInt(employeeId, 10);
    if (isNaN(empIdNum) || empIdNum < 1 || empIdNum > 9999) {
      results.failed.push({ employeeId, filename, error: 'Invalid employee ID' });
      return;
    }

    // ファイル名のサニタイズ（ディレクトリトラバーサル防止）
    const safeFilename = path.basename(filename);
    if (safeFilename !== filename || (!safeFilename.endsWith('.webm') && !safeFilename.endsWith('.mp4'))) {
      results.failed.push({ employeeId, filename, error: 'Invalid filename' });
      return;
    }

    const filePath = path.join(UPLOADS_BASE_DIR, String(empIdNum), safeFilename);

    try {
      if (fs.existsSync(filePath)) {
        // ファイルの物理削除
        fs.unlinkSync(filePath);

        // 親ディレクトリが空になった場合は、ディレクトリも削除する
        const dirPath = path.dirname(filePath);
        const remainingFiles = fs.readdirSync(dirPath);
        if (remainingFiles.length === 0) {
          fs.rmdirSync(dirPath);
        }

        results.success.push({ employeeId, filename });
      } else {
        results.failed.push({ employeeId, filename, error: 'Video file not found' });
      }
    } catch (error) {
      results.failed.push({ employeeId, filename, error: error.message });
    }
  });

  res.status(200).json({
    message: `${results.success.length} videos deleted successfully`,
    results
  });
});

// 社員データのひな形CSVダウンロード API
app.get('/api/employees/template', (req, res) => {
  const bom = '\ufeff'; // Excelの文字化けを防ぐためのUTF-8 BOM
  const header = '社員番号,氏名,ふりがな,職種,入社時期\n';
  const example = '9999,山田　太郎,やまだ　たろう,Java,202604\n9998,佐藤　花子,さとう　はなこ,QA,202604\n';
  
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="employee_template.csv"');
  res.send(bom + header + example);
});

// 社員データ一括インポート API (追加/更新)
app.post('/api/employees/import', (req, res) => {
  const { employees } = req.body;
  if (!Array.isArray(employees)) {
    return res.status(400).json({ error: '無効なデータ形式です。employees配列が必要です。' });
  }

  const errors = [];
  const updated = {};

  employees.forEach((emp, index) => {
    const { employeeId, name, furigana, dept, joinMonth } = emp;
    const empIdNum = parseInt(employeeId, 10);

    if (isNaN(empIdNum) || empIdNum < 1 || empIdNum > 9999) {
      errors.push(`インデックス ${index}: 社員番号が無効です (${employeeId})`);
      return;
    }
    if (!name || typeof name !== 'string') {
      errors.push(`インデックス ${index}: 氏名が必要です`);
      return;
    }
    const validDepts = ['CL', 'FR', 'Java', 'ML', 'QA'];
    if (!validDepts.includes(dept)) {
      errors.push(`インデックス ${index}: 職種が無効です (${dept})`);
      return;
    }
    if (!joinMonth || !/^\d{6}$/.test(joinMonth)) {
      errors.push(`インデックス ${index}: 入社時期が無効です (${joinMonth})`);
      return;
    }

    updated[String(empIdNum)] = { name, furigana, dept, joinMonth };
  });

  if (errors.length > 0) {
    return res.status(400).json({ error: 'バリデーションエラーが発生しました', details: errors });
  }

  // メモリ内のデータベースを更新し、ファイルに書き込む
  Object.assign(employeesDatabase, updated);

  try {
    fs.writeFileSync(employeesPath, JSON.stringify(employeesDatabase, null, 2), 'utf8');
    res.status(200).json({ 
      message: '社員情報のインポートが完了しました。', 
      count: Object.keys(updated).length 
    });
  } catch (error) {
    console.error('Failed to save employees.json:', error);
    res.status(500).json({ error: 'サーバー側での社員情報の保存に失敗しました。' });
  }
});

// クライアントエラーログ記録 API
app.post('/api/client-error', (req, res) => {
  console.error('[CLIENT ERROR]', req.body.error);
  if (req.body.stack) {
    console.error('[CLIENT STACK]', req.body.stack);
  }
  res.sendStatus(200);
});

// サーバー起動
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
