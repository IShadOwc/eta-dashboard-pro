# Instrukcja Wdrożenia Zabezpieczeń na Serwer Produkcyjny

Poniższa lista zawiera **dokładny wykaz zmodyfikowanych i nowo utworzonych plików**, dzięki czemu nie musisz kopiować całych folderów ani ryzykować nadpisania katalogów `uploads/` czy `backups/` na serwerze.

---

## 1. Pliki nowe i zmodyfikowane do wgrania na serwer

### A. Główny Backend (`Updated dashboardeta/backend/`)
* **Nowe pliki (utwórz/wgraj):**
  * `backend/utils/security.js` *(nagłówki HTTP, Rate Limiter, walidacja haseł, biała lista plików CAD/3D/wideo/biurowych, obsługa ciasteczek HttpOnly)*
  * `backend/utils/totp.js` *(obsługa 2FA Microsoft / Google Authenticator TOTP RFC 6238 + szyfrowanie AES-256-GCM)*
  * `backend/middleware/protectedUploadsMiddleware.js` *(ochrona `/uploads` per rola i właściciel skanu RCP / czatu / modułu)*
  * `backend/scripts/decryptBackup.js` *(narzędzie CLI do odszyfrowywania backupów `.enc`)*
* **Zmodyfikowane pliki (podmień):**
  * `backend/server.js`
  * `backend/models/User.js`
  * `backend/models/LoginHistory.js`
  * `backend/middleware/authMiddleware.js`
  * `backend/utils/socket.js`
  * `backend/routes/auth.js`
  * `backend/routes/admin.js`
  * `backend/routes/server.js`
  * `backend/routes/adminReports.js`
  * `backend/routes/migrationAudit.js`
  * `backend/routes/diagnostics.js`
  * `backend/routes/upload.js`
  * `backend/routes/software.js`
  * `backend/routes/documents.js`
  * `backend/routes/chat.js`
  * `backend/routes/tests.js`
  * `backend/services/emailService.js`
  * `backend/services/backupService.js`
  * `backend/services/rcpSyncService.js`

### B. Backend RCP (`Updated dashboardeta/rcp-backend/`)
* **Nowe pliki (utwórz/wgraj):**
  * `rcp-backend/utils/security.js`
  * `rcp-backend/utils/totp.js`
  * `rcp-backend/middleware/protectedUploadsMiddleware.js`
* **Zmodyfikowane pliki (podmień):**
  * `rcp-backend/server.js`
  * `rcp-backend/models/User.js`
  * `rcp-backend/middleware/authMiddleware.js`
  * `rcp-backend/routes/auth.js`
  * `rcp-backend/config/upload.js`
  * `rcp-backend/services/userSyncService.js`

### C. Backend Gwarancji (`Updated dashboardeta/warranty-backend/`)
* **Nowe pliki (utwórz/wgraj):**
  * `warranty-backend/utils/security.js`
  * `warranty-backend/middleware/protectedUploadsMiddleware.js`
* **Zmodyfikowane pliki (podmień):**
  * `warranty-backend/server.js`
  * `warranty-backend/models/MainHelpers.js`
  * `warranty-backend/middleware/authMiddleware.js`
  * `warranty-backend/routes/warranty.js`

### D. Frontend (`Updated dashboardeta/frontend/`)
* **Nowe pliki:**
  * `frontend/src/utils/qrCodeSvg.js` *(lokalny generator kodów QR SVG dla 2FA)*
* **Zmodyfikowane pliki:**
  * `frontend/vite.config.js`
  * `frontend/src/api/axios.js`
  * `frontend/src/api/rcpAxios.js`
  * `frontend/src/api/warrantyAxios.js`
  * `frontend/src/store/authStore.js`
  * `frontend/src/store/rcpAuthStore.js`
  * `frontend/src/pages/LoginPage.jsx`
  * `frontend/src/pages/SettingsPage.jsx`
  * `frontend/src/pages/AdminPage.jsx`
  * `frontend/src/components/TestExecutionModal.jsx`
* *(Na serwerze produkcyjnym wystarczy przebudować frontend komendą `npm run build` i wgrać zawartość katalogu `frontend/dist/`)*.

---

## 2. Brak konieczności instalacji nowych paczek `npm`!
Wszystkie nowe mechanizmy bezpieczeństwa (TOTP 2FA, generator QR SVG, nagłówki bezpieczeństwa, Rate Limiter, szyfrowanie AES-256-GCM, parser ciasteczek `HttpOnly`) zostały napisane w oparciu o natywne moduły Node.js (`crypto`, `tls`, `fs`), dzięki czemu **nie musisz doinstalowywać żadnych zewnętrznych bibliotek na serwerze**.

---

## 3. Dopisanie zmiennych do plików `.env` na serwerze

Upewnij się, że we wszystkich trzech plikach `.env` (`backend/.env`, `rcp-backend/.env`, `warranty-backend/.env`) ustawiony jest **dokładnie ten sam, długi klucz `JWT_SECRET`** (min. 32 znaki) oraz `ENCRYPTION_KEY`:

```env
# Wygeneruj losowe 64-znakowe klucze hex: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
JWT_SECRET=<WYGENERUJ_64_ZNAKOWY_KLUCZ_HEX>
ENCRYPTION_KEY=<WYGENERUJ_64_ZNAKOWY_KLUCZ_HEX>
BACKUP_ENCRYPTION_KEY=<WYGENERUJ_64_ZNAKOWY_KLUCZ_HEX>
ALLOWED_ORIGINS=http://localhost:5173,http://twoj-serwer:8000
ENABLE_MIGRATION_API=false
```
*(Po zakończeniu korzystania z kreatora migracji na serwerze zmień `ENABLE_MIGRATION_API=false`)*.

---

## 4. Zalecane utworzenie dedykowanego konta MySQL (zamiast `root`)

W konsoli MySQL na serwerze wykonaj poniższe zapytanie (zastępując `SilneHasloDB_2026!` własnym hasłem i wpisując je do `DB_USER` oraz `DB_PASS` w `.env`):

```sql
CREATE USER IF NOT EXISTS 'eta_app'@'127.0.0.1' IDENTIFIED BY 'SilneHasloDB_2026!';
CREATE USER IF NOT EXISTS 'eta_app'@'localhost' IDENTIFIED BY 'SilneHasloDB_2026!';

GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, CREATE VIEW, SHOW VIEW
ON `eta_dashboard_pro`.* TO 'eta_app'@'127.0.0.1', 'eta_app'@'localhost';

GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX
ON `eta_rcp_pro`.* TO 'eta_app'@'127.0.0.1', 'eta_app'@'localhost';

GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, CREATE VIEW, SHOW VIEW
ON `eta_warranty`.* TO 'eta_app'@'127.0.0.1', 'eta_app'@'localhost';

FLUSH PRIVILEGES;
```
