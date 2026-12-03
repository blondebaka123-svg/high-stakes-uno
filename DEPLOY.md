# Deploy High Stakes UNO (beginner guide)

You will: (1) install 2 tools, (2) run the game on your computer, (3) put the code on GitHub,
(4) host the server on Render, (5) host the website on Vercel, (6) connect them.
All free. Takes about 30-45 minutes the first time.

## Step 1: Install the tools
1. Node.js (version 22 LTS): https://nodejs.org  (download, install, keep clicking Next)
2. Git: https://git-scm.com/downloads
3. Make free accounts at https://github.com , https://render.com and https://vercel.com
   (on Render and Vercel choose "Sign up with GitHub").

Check it worked: open a terminal (Windows: search "Command Prompt"; Mac: open "Terminal") and type
`node -v` and `git --version`. Both should print a version number.

## Step 2: Run it on your computer
1. Unzip `high-stakes-uno.zip`. You get ONE folder called `high-stakes-uno`.
2. In the terminal, go into it:  `cd path/to/high-stakes-uno`
   (tip: type `cd ` then drag the folder into the terminal window).
3. Install everything:        `npm install`      (takes a minute or two)
4. Make the settings files:
   - Mac/Linux:  `cp server/.env.example server/.env` and `cp client/.env.example client/.env.local`
   - Windows:    `copy server\.env.example server\.env` and `copy client\.env.example client\.env.local`
5. Start the game:            `npm run dev`
6. Open http://localhost:3000 in a normal window AND a private/incognito window.
   Create a room in one, join with the 6-letter code in the other, ready up, start.
   (Stop it any time with Ctrl+C.)

If this does not work, stop here and fix it before continuing.

## Step 3: Put the code on GitHub
1. On github.com click the + (top right) -> New repository. Name: `high-stakes-uno`.
   Leave everything else empty/unchecked. Click Create repository.
2. In your terminal, inside the project folder, run these one at a time
   (replace YOUR-USERNAME):
   ```
   git init
   git add .
   git commit -m "first commit"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/high-stakes-uno.git
   git push -u origin main
   ```
   GitHub may open a browser window asking you to log in. Do that.
3. Refresh your repo page on GitHub. You should see your files.

## Step 4: Host the server on Render
1. render.com -> New + -> Web Service -> connect your GitHub repo `high-stakes-uno`.
2. Fill in:
   - Name: high-stakes-uno-server
   - Language: Node
   - Branch: main
   - Root Directory: (leave EMPTY)
   - Build Command:  `npm install && npm run build -w shared && npm run build -w server`
   - Start Command:  `npm run start -w server`
   - Instance Type: Free
3. Environment Variables -> add:
   - `NODE_VERSION` = `22`
   - `CLIENT_ORIGIN` = `http://localhost:3000`   (you will change this in Step 6)
4. Click Create Web Service and wait until it says "Live".
5. Copy your server URL (top of the page), like https://high-stakes-uno-server.onrender.com
6. Open that URL + `/health` in your browser. You should see {"ok":true}.

## Step 5: Host the website on Vercel
1. vercel.com -> Add New -> Project -> Import your GitHub repo.
2. Root Directory: click Edit and choose `client`.
3. Open "Build and Output Settings", switch on Override for these two:
   - Install Command: `cd .. && npm install`
   - Build Command:   `cd .. && npm run build -w shared && cd client && npm run build`
4. Environment Variables -> add:
   - `NEXT_PUBLIC_SERVER_URL` = your Render URL from Step 4 (with https://, NO slash at the end)
5. Click Deploy. When it finishes, copy your site URL, like https://high-stakes-uno.vercel.app

## Step 6: Connect them
1. Back on Render -> your service -> Environment -> change `CLIENT_ORIGIN` to your exact Vercel URL
   (https://high-stakes-uno.vercel.app, no slash at the end). Save. Render restarts by itself.
2. Open your Vercel URL on two devices/windows and play.

## Updating the game later
Change files, then in the terminal:
```
git add .
git commit -m "describe what you changed"
git push
```
Render and Vercel rebuild automatically.

## Troubleshooting
- "Disconnected from server" / nothing happens: CLIENT_ORIGIN on Render does not exactly match your
  Vercel URL, or NEXT_PUBLIC_SERVER_URL on Vercel is wrong. After changing NEXT_PUBLIC_SERVER_URL you
  must Redeploy on Vercel (Deployments -> ... -> Redeploy).
- First load is slow (30-60 s): Render's free plan sleeps. Open the /health URL first to wake it up.
- Vercel build error about "@hsuno/shared": the Install/Build commands in Step 5 were not saved.
- Games vanish after you push an update: rooms live in server memory and reset on every deploy.
- Refreshing the page mid-game kicks you out (reconnect is not built yet).
- "git push" asks for a password: use the browser login prompt, or install GitHub Desktop.
