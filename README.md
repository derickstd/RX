# Rx
Run on Windows: install Node.js LTS from nodejs.org, open PowerShell in this folder:
    npm install
    npm run dev        (opens on http://localhost:5173)
    npm test           (runs the wallet rules tests)
Production: create a free Supabase project, run supabase/schema.sql, copy .env.example to .env and fill the keys.
Android/iOS later: npm i @capacitor/core @capacitor/cli, then npx cap add android.
