PoQuickForms v5.1 - Local + Railway-ready (JSON storage)


Quick local test:
1. Unzip and open PowerShell/Terminal in the project folder.
2. Run: npm install --legacy-peer-deps
3. Run locally: npm run local
4. Scan the ASCII QR printed in the terminal (Linked Devices -> Link a Device)
5. Open Admin: http://localhost:3000/admin
   - Admin ID: 8460165085
   - Password: Sushil8090@

Notes:
- index.local.js prints QR in PowerShell using qrcode-terminal.
- index.js auto-switches headless on Railway (set HEADLESS=true).
- Forms are scanned recursively from /forms (all subfolders included).
- All data stored as JSON files under /data and /rules.json.
