# EC2 (Amazon Linux 2023) デプロイ & HTTPS化手順書

本アプリケーションは、ブラウザのセキュリティ制限により、**ローカル環境（localhost）以外では HTTPS（暗号化通信）でアクセスしないとカメラ・マイクが作動しません**。
以下は、EC2（Amazon Linux 2023）にアプリケーションをデプロイし、ウェブサービスとして安全かつ正常に運用するための手順です。

---

## 1. EC2 インスタンスの準備と Docker インストール

Amazon Linux 2023 (AL2023) に接続し、以下のコマンドを実行して Docker および Docker Compose をインストールします。

```bash
# パッケージの更新
sudo dnf update -y

# Docker のインストール
sudo dnf install -y docker

# Docker Compose のインストール
sudo dnf install -y docker-compose-plugin

# Docker サービスの起動と自動起動有効化
sudo systemctl start docker
sudo systemctl enable docker

# ec2-user を docker グループに追加 (再ログイン後に反映)
sudo usermod -aG docker ec2-user
```

> [!NOTE]
> `usermod` コマンド実行後は、一度EC2から切断し、再度SSHログインすることで `sudo` なしで `docker` コマンドが実行できるようになります。

---

## 2. アプリケーションの配置と起動

Gitなどを利用して、EC2上の任意のディレクトリ（例: `/home/ec2-user/recording-app`）にプロジェクトファイルを配置します。

### ディレクトリ構造の確認
```
/home/ec2-user/recording-app/
├── Dockerfile
├── docker-compose.yml
├── package.json
├── server.js
└── public/
    ├── uploads/  <-- ※ここに動画が保存されます
    ...
```

### コンテナの起動
以下のコマンドでコンテナをバックグラウンドで起動します。

```bash
docker compose up -d --build
```

---

## 3. 本番環境での HTTPS 化アプローチ

EC2のパブリックIPアドレス（例: `http://54.xx.xx.xx:3000`）のままでは、ブラウザの制限によりカメラ・マイクの権限を許可できません。以下のいずれかの方法で HTTPS 化を行います。

### アプローチ A: AWS ALB (Application Load Balancer) を使用する (推奨)
AWSのマネージドサービスをフルに活用し、最も安全かつ安定した本番構成を構築する方法です。

```mermaid
graph LR
    User[ブラウザ (HTTPS)] -->|ポート 443| ALB[AWS ALB + ACM証明書]
    ALB -->|ポート 3000 (HTTP)| EC2[EC2 (Dockerコンテナ)]
```

#### 手順:
1. **ドメインの取得**: お持ちのドメイン、または AWS Route 53 等でドメインを取得します。
2. **ACM (AWS Certificate Manager) で証明書取得**: 取得したドメインに対するパブリック証明書をACMでリクエスト（無料）します。
3. **ターゲットグループの作成**:
   - プロトコル: `HTTP`、ポート: `3000`
   - 対象にデプロイ先の EC2 インスタンスを指定。
4. **ALB の作成**:
   - リスナー: `HTTPS (ポート 443)` を設定し、ACMで取得した証明書を選択。
   - 転送先: 先ほど作成したターゲットグループ。
   - (任意) `HTTP (ポート 80)` リスナーも作成し、`HTTPS (443)` へリダイレクトするルールを設定。
5. **Route 53 レコードの設定**: ドメイン（例: `recorder.example.com`）のエイリアス先として作成した ALB を指定します。
6. **EC2セキュリティグループの変更**: ポート `3000` へのインバウンドを **ALBのセキュリティグループからのみ** に制限し、直接アクセスを防ぎます。

---

### アプローチ B: EC2 上に Nginx を導入し Let's Encrypt で SSL 化する (単一サーバー構成)
ロードバランサーを使わず、EC2インスタンス単体で Let's Encrypt（無料のSSL証明書発行サービス）を使用して HTTPS 化する手順です。

```mermaid
graph LR
    User[ブラウザ (HTTPS)] -->|ポート 443| Nginx[Nginx (リバースプロキシ + Let's Encrypt)]
    Nginx -->|localhost:3000| App[Node.js コンテナ]
```

#### 手順:
1. **DNSの設定**: お手持ちのドメインのAレコードに、EC2のパブリックEIP（Elastic IP）を設定します。
2. **EC2に Nginx と Certbot をインストール**:
   ```bash
   sudo dnf install -y nginx
   sudo dnf install -y python3-pip
   sudo pip3 install certbot certbot-nginx
   ```
3. **Nginx の設定**: `/etc/nginx/conf.d/recorder.conf` を作成し、HTTP（ポート80）でのリバースプロキシを設定します。
   ```nginx
    server {
        listen 80;
        server_name recorder.example.com; # 取得したドメイン

        # 動画などの大容量アップロードを許容
        client_max_body_size 100M;

        # /admin 配下のIP制限 (221.241.89.198 のみ許可)
        location /admin {
            allow 221.241.89.198;
            deny all;

            proxy_pass http://localhost:3000;
            proxy_http_version 1.1;
            proxy_set_header Upgrade $http_upgrade;
            proxy_set_header Connection 'upgrade';
            proxy_set_header Host $host;
            proxy_cache_bypass $http_upgrade;
        }

        # 一般ユーザー画面およびその他のIP制限 (221.241.89.198 と 118.237.255.201 のみ許可)
        location / {
            allow 221.241.89.198;
            allow 118.237.255.201;
            deny all;

            proxy_pass http://localhost:3000;
            proxy_http_version 1.1;
            proxy_set_header Upgrade $http_upgrade;
            proxy_set_header Connection 'upgrade';
            proxy_set_header Host $host;
            proxy_cache_bypass $http_upgrade;
        }
    }
   ```
4. **証明書の取得と適用**:
   ```bash
   # Nginxの再起動
   sudo systemctl restart nginx
   # SSL証明書の自動取得と適用
   sudo certbot --nginx -d recorder.example.com
   ```
   ※プロンプトに従ってメールアドレス等を入力すると、Nginxの設定ファイルが自動的にHTTPS通信（ポート443）を受け付けるように書き換えられます。
5. **EC2セキュリティグループの変更**: インバウンドルールで `HTTP (80)` と `HTTPS (443)` を解放します。ポート `3000` は外部に公開しないように閉じます。

---

## 4. 運用・バックアップのポイント

- **動画データの永続化**:
  `docker-compose.yml` でホストの `./public/uploads` ディレクトリをコンテナにマウントしているため、コンテナのビルドや再起動によって保存済みの動画が消えることはありません。
- **ディスク容量の監視**:
  動画ファイルはEC2のEBS（ストレージ）に直接保存されます。長期間の運用や大量の録画が行われる場合は、EBSの空き容量を定期的に確認し、必要に応じてAmazon S3へのスクリプト等による退避・自動バックアップを検討してください。
