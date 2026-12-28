# ETA Dashboard Pro

> **Zintegrowany firmowy system ERP / MES / Service Desk / RCP / Zarządzania Flotą** — zaprojektowany jako modułowa platforma webowa z architekturą wielousługową, komunikacją w czasie rzeczywistym oraz zabezpieczeniami zgodnymi z normą **ISO/IEC 27001**.

![Status](https://img.shields.io/badge/status-Internal%20Production-orange?style=flat-square)
![License](https://img.shields.io/badge/license-Proprietary%20%E2%80%94%20All%20Rights%20Reserved-red?style=flat-square)
![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)
![TailwindCSS](https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-Express%205-339933?style=flat-square&logo=node.js&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-Sequelize%206-4479A1?style=flat-square&logo=mysql&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-4.8-010101?style=flat-square&logo=socket.io&logoColor=white)

---

## Spis treści

- [Architektura systemu](#architektura-systemu)
- [Moduły i wprowadzone funkcjonalności](#moduły-i-wprowadzone-funkcjonalności)
- [Bezpieczeństwo i zgodność z ISO/IEC 27001](#bezpieczeństwo-i-zgodność-z-isoiec-27001)
- [Stos technologiczny](#stos-technologiczny)
- [Struktura repozytorium](#struktura-repozytorium)
- [Uruchomienie lokalne](#uruchomienie-lokalne)
- [Licencja](#licencja)

---

## Architektura systemu

Platforma składa się z jednolitego interfejsu SPA (**React + Vite**) oraz **czterech wyspecjalizowanych serwisów backendowych Node.js (Express 5 + Sequelize + MySQL)** współdzielących uwierzytelnianie JWT/HttpOnly i centralną bazę użytkowników:

```mermaid
flowchart TB
    UI["Frontend SPA<br/>React 19 + Vite 8 + Tailwind CSS 4"]

    UI -->|"/api & Socket.IO"| MAIN["backend (:5000)<br/>ERP / Produkcja / QA / Poczta / Executive"]
    UI -->|"/api/rcp"| RCP["rcp-backend (:5001)<br/>Rejestracja Czasu Pracy (RCP)"]
    UI -->|"/api/warranty"| WAR["warranty-backend (:5002)<br/>Gwarancje i Serwis"]
    UI -->|"/api/baza"| BAZA["baza-backend (:5003)<br/>Flota, Warsztat, Beczki, Magazyn"]

    MAIN --> DB1[("MySQL: eta_dashboard_pro")]
    RCP --> DB2[("MySQL: eta_rcp_pro")]
    WAR --> DB3[("MySQL: eta_warranty")]
    BAZA --> DB4[("MySQL: ETA_Baza")]

    MAIN <-->|"OAuth2 / Graph API"| MS365["Microsoft 365<br/>Exchange Online"]
    WAR <-->|"OAuth2 / Graph API"| MS365
```

| Usługa | Katalog | Domyślny port | Baza danych | Zakres odpowiedzialności |
| :--- | :--- | :---: | :--- | :--- |
| **Frontend SPA** | `frontend/` | `5173` (dev) | — | Wspólny interfejs wszystkich modułów z przełącznikiem aplikacji (`AppSwitcher`) |
| **Główny Backend** | `backend/` | `5000` | `eta_dashboard_pro` | Zamówienia, produkcja, magazyn, BOM, dokumentacja, QA, zapytania ofertowe, Executive Portal, czat, backupy |
| **Backend RCP** | `rcp-backend/` | `5001` | `eta_rcp_pro` | Ewidencja czasu pracy, harmonogramy, urlopy/święta, akceptacja miesięcy, raporty Excel |
| **Backend Gwarancji** | `warranty-backend/` | `5002` | `eta_warranty` | Zgłoszenia gwarancyjne i serwisowe, kontrakty, dostawcy, skrzynka e-mail, mapa realizacji |
| **Backend ETA Baza** | `baza-backend/` | `5003` | `ETA_Baza` | Flota pojazdów, interaktywny diagram pojazdu, beczki, bębny, części, rezerwacje, mapa 2D magazynu |

---

## Moduły i wprowadzone funkcjonalności

### 1. ETA Dashboard Pro (`backend` + `frontend`)
- **Panel główny i Analityka BI** — konfigurowalne widżety (`react-grid-layout`), wykresy (`Recharts`), eksport raportów zarządczych oraz opcjonalna integracja **Power BI** (autoryzowana kluczem `POWERBI_API_KEY`).
- **Zamówienia i Produkcja** — widok listy oraz tablicy **Kanban**, zarządzanie produktami, numeracją seryjną, statusami realizacji, generowaniem protokołów i deklaracji zgodności (eksport PDF/DOCX).
- **Magazyn, Komponenty i BOM** — zarządzanie szafami/lokalizacjami, partiami i numerami seryjnymi, dostawami, szablonami BOM, **kalkulatorem zapotrzebowania BOM** oraz alertami niskich stanów magazynowych.
- **Klienci i Mapa** — baza kontrahentów z panelem szczegółów oraz interaktywną mapą (`Leaflet` / `react-leaflet`).
- **Dokumentacja z wersjonowaniem** — hierarchia folderów, kontrola wersji dokumentów, relacje rodzic–dziecko, komentarze, podgląd DOCX (`docx-preview`), masowy import oraz dziennik zmian.
- **Oprogramowanie i QA (Test Management)** — projekty oprogramowania, iteracje, upload dużych plików w częściach (*chunked upload*), szablony i wykonania przypadków testowych, defekty, zgłoszenia QA, eksport raportów QA do DOCX.
- **Zapytania Ofertowe i Poczta Microsoft 365** — dwukierunkowa synchronizacja ze skrzynkami **Microsoft Exchange Online (Graph API)** dla modułów Dashboard, Serwis/Gwarancje i Oferty (z fallbackiem SMTP/IMAP), szyfrowanie załączników i treści, linkowanie wątków z zamówieniami.
- **Harmonogram Gantta i Kalendarz Globalny** — interaktywny wykres Gantta (`gantt-task-react`), import harmonogramów, wspólny kalendarz (`FullCalendar`) z przypomnieniami e-mail i powiadomieniami.
- **Komunikacja i Współpraca** — czat zespołowy w czasie rzeczywistym (`Socket.IO`) z potwierdzeniami odczytu, notatki prywatne i współdzielone z edytorem WYSIWYG (`TipTap`), globalne wyszukiwanie (`GlobalSearch`) i dzwonek powiadomień.
- **Executive Portal** — wydzielony panel zarządczy z osobną kontrolą dostępu, analizą finansową, szczegółami encji oraz kreatorem niestandardowych eksportów (XLSX / PDF).
- **Administracja, Serwer i Backupy** — zarządzanie użytkownikami i rolami per moduł, **Kosz (Trash)** z możliwością przywracania, monitoring zasobów serwera (`systeminformation`), automatyczne szyfrowane kopie zapasowe MySQL (AES-256-GCM) + podgląd statusu NAS, kreator i audyt migracji danych.

### 2. Moduł RCP — Rejestracja Czasu Pracy (`rcp-backend`)
- Rejestracja wpisów czasu pracy, kalendarz pracownika, konfigurator grafików i nadpisań harmonogramu.
- Obsługa dni wolnych, świąt, projektów, wniosków projektowych oraz zamykania/zatwierdzania miesięcy.
- Generowanie raportów i zestawień do formatu **Excel (`.xlsx`)** z użyciem `ExcelJS`.

### 3. Moduł Gwarancji i Serwisu (`warranty-backend`)
- Pełna obsługa zgłoszeń gwarancyjnych i serwisowych, kontraktów serwisowych, bazy urządzeń i dostawców.
- **5 trybów interfejsu użytkownika** (`Simple`, `Compact`, `Board`, `Workspace`, `Guided`) dopasowanych do preferencji zespołu.
- Wbudowana skrzynka odbiorcza/nadawcza zintegrowana z **Microsoft Graph API** (oraz opcjonalnie SMTP/IMAP/POP3), automatyczne parowanie wątków e-mail ze zgłoszeniami oraz mapa serwisowa.

### 4. Moduł ETA Baza — Flota, Warsztat i Magazyn (`baza-backend`)
- Zarządzanie flotą pojazdów z **interaktywnym diagramem pojazdu**, historią przeglądów i częściami.
- Ewidencja beczek, bębnów, rezerwacji, kalendarz zasobów oraz **interaktywna mapa 2D magazynu**.

---

## Bezpieczeństwo i zgodność z ISO/IEC 27001

W projekcie wdrożono kompleksowe mechanizmy ochrony danych i kontroli dostępu (dokumentacja w [`docs/iso27001/`](docs/iso27001/)):

- **Uwierzytelnianie i 2FA (TOTP RFC 6238)** — hashowanie haseł (`bcrypt`), tokeny JWT w bezpiecznych ciasteczkach `HttpOnly`, uwierzytelnianie dwuskładnikowe (Microsoft / Google Authenticator) z lokalnym generatorem kodów QR SVG oraz mechanizmem zaufanej przeglądarki.
- **Szyfrowanie AES-256-GCM** — uwierzytelnione szyfrowanie wrażliwych pól bazodanowych, sekretów TOTP, załączników na dysku oraz automatycznych kopii zapasowych `.enc` (z dedykowanym narzędziem CLI `backend/scripts/decryptBackup.js`).
- **Kontrola dostępu (RBAC)** — granularne uprawnienia per moduł (`dashboard`, `rcp`, `warranty`, `baza`, `executive`), ochrona statycznych zasobów `/uploads` na poziomie middleware z weryfikacją roli i właściciela.
- **Ochrona warstwy HTTP** — nagłówki bezpieczeństwa (odpowiednik Helmet: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `HSTS`), Rate Limiter przeciwko atakom Brute-Force/DoS, ścisła biała lista rozszerzeń plików (z blokadą skryptów i plików wykonywalnych), rygorystyczna polityka siły haseł oraz dziennik zdarzeń (`AuditLog` i `LoginHistory`).
- **Higiena sekretów** — wszystkie klucze kryptograficzne, hasła i dane dostępowe Microsoft Graph / SMTP są ładowane wyłącznie ze zmiennych środowiskowych (`.env`, wykluczone z Git).

---

## Stos technologiczny

| Warstwa | Technologie i biblioteki |
| :--- | :--- |
| **Frontend** | React 19, Vite 8, Tailwind CSS 4, React Router 7, Zustand, Redux Toolkit, Axios, Framer Motion, Lucide React |
| **Wizualizacja i Edytory** | Recharts, FullCalendar 6, Leaflet / React-Leaflet, Gantt Task React, TipTap 3, React Grid Layout, Docx Preview, XLSX, html2pdf.js, JSZip |
| **Backend** | Node.js (ESM), Express 5, Sequelize 6, MySQL2, Socket.IO 4.8, Multer, Node-Cron, Archiver, ExcelJS, Mammoth, Systeminformation |
| **Bezpieczeństwo i Poczta** | Native `crypto` (AES-256-GCM, TOTP), `bcrypt`, `jsonwebtoken`, Microsoft Graph API (OAuth2), Nodemailer |
| **Baza danych** | MySQL / MariaDB (4 odseparowane schematy z kontrolowanym dostępem międzybazowym) |

---

## Struktura repozytorium

```text
.
├── backend/              # Główny serwer API (ERP, Produkcja, QA, Poczta, Executive, Socket.IO)
│   ├── config/           # Konfiguracja bazy danych i szablonów projektów
│   ├── middleware/       # Autoryzacja JWT, uprawnienia RBAC, ochrona /uploads
│   ├── models/           # Modele Sequelize (60+ encji domenowych)
│   ├── routes/           # Endpointy REST API
│   ├── scripts/          # Narzędzia administracyjne i CLI (m.in. decryptBackup.js)
│   ├── services/         # Logika biznesowa, Microsoft Graph, backupy, analityka, synchronizacja
│   └── utils/            # Szyfrowanie AES-256-GCM, TOTP 2FA, security headers, Socket.IO, logger
├── rcp-backend/          # Mikroserwis Rejestracji Czasu Pracy (RCP)
├── warranty-backend/     # Mikroserwis Gwarancji i Serwisu
├── baza-backend/         # Mikroserwis Floty, Warsztatu i Magazynu (ETA Baza)
├── frontend/             # Aplikacja SPA (React 19 + Vite 8 + Tailwind CSS 4)
├── docs/iso27001/        # Dokumentacja polityk SZBI oraz instrukcja wdrożenia na serwer
├── LICENSE               # Licencja własnościowa (All Rights Reserved)
└── .gitignore            # Reguły wykluczania sekretów, backupów, dumpów SQL i plików roboczych
```

---

## Uruchomienie lokalne

### Wymagania wstępne
- **Node.js** `>= 20 LTS`
- **MySQL** `8.0+` lub **MariaDB** `10.6+`

### 1. Konfiguracja zmiennych środowiskowych
W każdym z czterech katalogów backendowych skopiuj plik `.env.example` do `.env` i uzupełnij dane bazy MySQL, klucze kryptograficzne oraz (opcjonalnie) konfigurację Microsoft Graph / SMTP:

```bash
cp backend/.env.example backend/.env
cp rcp-backend/.env.example rcp-backend/.env
cp warranty-backend/.env.example warranty-backend/.env
cp baza-backend/.env.example baza-backend/.env
```

> **Ważne:** Klucze `JWT_SECRET` oraz `ENCRYPTION_KEY` (64 znaki hex) muszą być **identyczne** we wszystkich 4 plikach `.env`, aby sesje użytkownika działały płynnie między modułami. Możesz je wygenerować poleceniem:
> ```bash
> node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
> ```

### 2. Instalacja zależności
```bash
cd backend && npm install
cd ../rcp-backend && npm install
cd ../warranty-backend && npm install
cd ../baza-backend && npm install
cd ../frontend && npm install
```

### 3. Uruchomienie serwisów (tryb deweloperski)
Uruchom każdy serwis w osobnym terminalu:
```bash
# Terminal 1 — Główny backend (:5000)
cd backend && npm start

# Terminal 2 — Backend RCP (:5001)
cd rcp-backend && npm run dev

# Terminal 3 — Backend Gwarancji (:5002)
cd warranty-backend && npm run dev

# Terminal 4 — Backend ETA Baza (:5003)
cd baza-backend && npm run dev

# Terminal 5 — Frontend SPA (:5173)
cd frontend && npm run dev
```

Szczegółowa instrukcja wdrożenia produkcyjnego i konfiguracji uprawnień MySQL znajduje się w pliku [`docs/iso27001/INSTRUKCJA_WDROZENIA_NA_SERWER.md`](docs/iso27001/INSTRUKCJA_WDROZENIA_NA_SERWER.md).

---

## Licencja

**Proprietary — All Rights Reserved.**  
Szczegóły znajdują się w pliku [`LICENSE`](LICENSE). Oprogramowanie jest wewnętrzną aplikacją firmową — kopiowanie, rozpowszechnianie oraz udostępnianie osobom trzecim bez pisemnej zgody właściciela jest zabronione.
