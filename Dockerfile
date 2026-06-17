# 軽量な Node.js alpine イメージを使用
FROM node:18-alpine

# コンテナ内の作業ディレクトリを設定
WORKDIR /usr/src/app

# パッケージ定義ファイルをコピー
COPY package*.json ./

# 依存パッケージをインストール (package-lock.json がなくても動作する npm install を使用)
RUN npm install --omit=dev

# アプリケーションソースコードをコピー
COPY . .

# アプリケーションが使用するポートを公開
EXPOSE 3000

# 起動コマンド
CMD [ "npm", "start" ]
