# Dokumentacja Bezpieczeństwa Systemu (SZBI) — Zgodność z ISO/IEC 27001:2022

**System:** Zintegrowana Platforma ETA (Dashboard ETA, System RCP, Moduł Gwarancji)  
**Wersja dokumentu:** 1.0  
**Klasyfikacja:** Poufne — Użytek Wewnętrzny / Audytowy  

---

## 1. Polityka Kontroli Dostępu i Zarządzania Tożsamością (ISO/IEC 27001 A.5.15, A.5.17, A.5.18, A.8.2, A.8.3, A.8.5)

### 1.1. Zasady uwierzytelniania użytkowników
1. **Unikalne identyfikatory:** Każdy pracownik i administrator posiada indywidualne konto użytkownika w bazie `users` (`eta_dashboard_pro` oraz `eta_rcp_pro`). Konta współdzielone są zabronione.
2. **Polityka haseł:**
   * Hasła przechowywane są wyłącznie w postaci kryptograficznych skrótów `bcrypt` (cost factor 10 z indywidualną solą).
   * Wymagana minimalna złożoność hasła przy zmianie: co najmniej **10 znaków**, w tym mała litera, wielka litera, cyfra oraz znak specjalny.
   * System automatycznie migruje jakiekolwiek historyczne wpisy haseł do formatu `bcrypt` podczas uruchomienia.
3. **Weryfikacja dwuskładnikowa (2FA / MFA):**
   * System obsługuje standard **RFC 6238 TOTP** współpracujący z aplikacjami **Microsoft Authenticator** oraz **Google Authenticator**.
   * Sekret 2FA użytkownika jest generowany lokalnie, a kod QR renderowany jest bezpośrednio w przeglądarce w formacie wektorowym SVG (sekret nigdy nie jest wysyłany do zewnętrznych serwerów generujących kody QR).
   * Sekret 2FA w spoczynku w bazie danych jest zaszyfrowany algorytmem **AES-256-GCM**.
   * Po pomyślnej weryfikacji 2FA przy logowaniu system może zapamiętać zaufaną przeglądarkę na **60 minut** (`eta_2fa_trusted` — podpisane kryptograficznie ciasteczko `HttpOnly`, powiązane z `token_version` użytkownika, zgodnie z NIST SP 800-63B AAL2). Logowanie z innego urządzenia/przeglądarki lub zmiana hasła natychmiast wymusza ponowne podanie kodu 2FA, a operacje krytyczne (zmiana hasła administratora) zawsze wymagają świeżego kodu 2FA (Step-Up Authentication).
4. **Ochrona przed atakami Brute-Force:**
   * Endpointy logowania (`/api/auth/login`, `/api/rcp/auth/login`, `/verify-2fa`) są chronione mechanizmem Rate Limitingu (maksymalnie 15 prób w oknie 15 minut z jednego adresu IP).
   * Po **5 nieudanych próbach logowania** z rzędu konto jest automatycznie blokowane na **15 minut** (`locked_until`), a incydent jest rejestrowany w `LoginHistory` oraz `AuditLog` ze statusem `ACCOUNT_LOCKOUT`.

### 1.2. Kontrola dostępu do zasobów i plików (RBAC + Ochrona przed IDOR)
1. **Dostęp do API:** Wszystkie trasy operacyjne wymagają ważnego tokenu JWT (`protect`) oraz weryfikacji uprawnień modułowych (`requirePermission`, `adminProtect`, `attachRole` w Gwarancjach).
2. **Natychmiastowe unieważnianie sesji:** Każde konto posiada licznik wersji tokenu (`token_version`). Zmiana hasła, reset 2FA lub dezaktywacja konta (`is_active = 0` w RCP) natychmiast unieważnia wszystkie wcześniej wydane tokeny JWT oraz aktywne połączenia WebSocket (`Socket.io`).
3. **Chronione repozytorium plików (`/uploads`):**
   * Katalog `/uploads` nie jest dostępny publicznie. Każde żądanie pobrania pliku przechodzi przez weryfikację sesji (`Bearer` lub ciasteczko `HttpOnly; SameSite=Lax`) oraz kontrolę uprawnień per rola/właściciel:
     * **Skany RCP (`rcp_month_status`):** dostępne wyłącznie dla właściciela skanu oraz uprawnionych kadr/administratora (`rcp_reports.read`).
     * **Załączniki czatu prywatnego:** dostępne wyłącznie dla nadawcy i odbiorcy wiadomości.
     * **Dokumenty, Oprogramowanie, Produkty, Zamówienia, Usterki, Testy:** dostępne wyłącznie dla użytkowników posiadających uprawnienie `read` do danego modułu.
     * **Załączniki Gwarancyjne:** dostępne wyłącznie dla użytkowników z aktywną rolą w module Gwarancji.

---

## 2. Polityka Kryptografii i Zarządzania Kluczami (ISO/IEC 27001 A.8.24)

1. **Klucze podpisu sesji (`JWT_SECRET`):**
   * Wymagany losowy klucz kryptograficzny o długości minimum 256 bitów (64 znaki hex) przechowywany wyłącznie w pliku `.env` poza repozytorium kodu.
   * Serwery odmawiają uruchomienia (`process.exit(1)`), jeśli wykryją brak klucza lub klucz domyślny.
2. **Szyfrowanie danych wrażliwych w spoczynku (`ENCRYPTION_KEY`, `BACKUP_ENCRYPTION_KEY`):**
   * Sekrety TOTP 2FA oraz archiwa kopii zapasowych są szyfrowane symetrycznym szyfrem uwierzytelnionym **AES-256-GCM** z losowym 96-bitowym wektorem inicjalizującym (IV) oraz 128-bitowym znacznikiem integralności (Auth Tag).
3. **Szyfrowanie w tranzycie (TLS):**
   * Komunikacja z serwerami pocztowymi SMTP/IMAPS odbywa się wyłącznie po szyfrowanym kanale TLS (porty 465 / 993) z weryfikacją certyfikatów (`rejectUnauthorized: true`).

---

## 3. Polityka Kopii Zapasowych i Odtwarzania po Awarii — DRP (ISO/IEC 27001 A.8.13, A.5.30)

1. **Harmonogram automatycznych kopii zapasowych:**
   * Codziennie o godzinie `00:00` usługa `backupService.js` wykonuje pełny zrzut trzech baz danych (`eta_dashboard_pro`, `eta_rcp_pro`, `eta_warranty`) oraz archiwum ZIP katalogu `uploads/`.
2. **Bezpieczeństwo procesu backupu:**
   * Hasło bazy danych nie jest przekazywane w argumentach linii poleceń procesu, lecz w izolowanej zmiennej środowiskowej procesu potomnego.
   * Każdy wygenerowany plik `.sql` i `.zip` jest automatycznie szyfrowany kluczem `BACKUP_ENCRYPTION_KEY` (AES-256-GCM) do pliku `.enc`.
3. **Procedura awaryjnego odszyfrowania i odtworzenia:**
   * Aby odszyfrować kopię zapasową podczas odtwarzania systemu:
     ```bash
     node backend/scripts/decryptBackup.js backups/eta_dashboard_pro/backup_...sql.enc odtworzony.sql
     ```

---

## 4. Rejestr Audytowy i Monitoring Zdarzeń (ISO/IEC 27001 A.8.15, A.8.16)

1. **Zakres rejestrowanych zdarzeń:**
   * Wszystkie udane i nieudane próby logowania (`SUCCESS`, `FAILED_PASSWORD`, `FAILED_2FA`, `LOCKED_OUT`) wraz z adresem IP klienta, nagłówkiem `User-Agent` oraz znacznikiem czasu w tabeli `login_history`.
   * Zdarzenia administracyjne i bezpieczeństwa w tabeli `audit_logs`: utworzenie/edycja/usunięcie konta, zmiana hasła, włączenie/wyłączenie/reset 2FA, odblokowanie konta, odmowa dostępu do chronionego pliku (`FORBIDDEN_FILE_ACCESS`), zmiana ustawień systemowych.
   * Pełna historia operacji na sprawach gwarancyjnych w tabeli `warranty_audits`.

---

## 5. Rejestr Czynności Przetwarzania Danych Osobowych (RODO / ISO/IEC 27001 A.5.34)

| Moduł | Kategoria osób | Zakres danych osobowych | Cel przetwarzania | Zastosowane środki techniczne |
| :--- | :--- | :--- | :--- | :--- |
| **System RCP** | Pracownicy i współpracownicy | Imię, nazwisko, e-mail służbowy, ewidencja godzin pracy, urlopy/absencje, skany kart czasu pracy | Ewidencja i rozliczanie czasu pracy zgodnie z Kodeksem Pracy | Autoryzacja JWT + 2FA, izolacja dostępu do skanów RCP wyłącznie dla właściciela i kadr (`protectedUploadsMiddleware`) |
| **Dashboard ETA** | Pracownicy, przedstawiciele klientów | Imię, nazwisko, e-mail, historia aktywności i logowań (`IP`, `User-Agent`) | Realizacja zamówień produkcyjnych, obieg dokumentacji technicznej i bezpieczeństwo IT | Haszowanie `bcrypt`, RBAC per moduł, szyfrowane kopie zapasowe AES-256-GCM |
| **Moduł Gwarancji** | Zgłaszający usterki (PKP PLK / kontrahenci), serwisanci | Imię, nazwisko, służbowy adres e-mail i telefon kontaktowy zgłaszającego | Obsługa zgłoszeń gwarancyjnych i zobowiązań SLA | Dostęp ograniczony do ról gwarancyjnych (`warranty_roles`), pełny rejestr audytowy `warranty_audits` |
