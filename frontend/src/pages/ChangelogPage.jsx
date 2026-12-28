import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Link } from 'react-router-dom';
import {
  Sparkles,
  Package,
  ShoppingCart,
  MessageSquare,
  FileText,
  HardDrive,
  Code,
  ClipboardCheck,
  CalendarDays,
  Calendar,
  Server,
  Shield,
  Layers,
  Search,
  CheckCircle2,
  XCircle,
  ArrowRight,
  Zap,
  Palette,
  ExternalLink,
  ChevronRight,
  Info,
  Check,
  Bell,
  Clock,
  Eye,
  SlidersHorizontal,
  LayoutGrid,
  ListFilter,
  Plus,
  Trash2,
  X,
  Cpu,
  Database,
  Radio,
  Lock,
  Mail,
  Flame,
  Rocket
} from 'lucide-react';
import axios from 'axios';
import toast from 'react-hot-toast';
import API_URL from '../config';
import useAuthStore from '../store/authStore';

// Domyślne wbudowane wpisy porównawcze ze starym systemem
const DEFAULT_CHANGELOG_ITEMS = [
  // --- PRODUKTY I ZAMÓWIENIA ---
  {
    id: 'prod-doc-check',
    category: 'products_orders',
    categoryName: 'Produkty i Zamówienia',
    title: 'Wskaźnik statusu dokumentacji produktu (Checkmark)',
    tag: 'Produkty',
    type: 'NOWOŚĆ',
    version: 'v2.0.0',
    iconName: 'Package',
    link: '/products',
    linkLabel: 'Otwórz moduł Produkty',
    oldSystem: 'Brak jakiegokolwiek powiązania dokumentów z kartoteką produktu w bazie. Aby sprawdzić, czy urządzenie posiada instrukcję, schemat lub certyfikat, należało ręcznie przeszukiwać foldery dysku sieciowego.',
    newSystem: 'Dodano interaktywny wskaźnik checkmark w tabeli i widoku produktów. Wyświetla zielony znacznik przy komplecie dokumentacji lub szary/ostrzegawczy przy brakach. Po najechaniu lub kliknięciu pojawia się okienko ze szczegółową listą wymaganych załączników (np. DTR, schemat, deklaracja CE) i ich stanem.',
    benefit: 'Pracownicy montażu i kontroli jakości jednym rzutem oka wiedzą, czy dany wyrób gotowy posiada kompletną dokumentację dopuszczającą go do wydania klientowi.'
  },
  {
    id: 'prod-bom-tree',
    category: 'products_orders',
    categoryName: 'Produkty i Zamówienia',
    title: 'Hierarchiczna struktura BOM (Zestawienie Komponentów)',
    tag: 'Produkty',
    type: 'ULEPSZENIE',
    version: 'v2.0.0',
    iconName: 'Package',
    link: '/products',
    linkLabel: 'Przejdź do Produktów',
    oldSystem: 'Produkty były tylko płaskim rekordem w tabeli bazy bez powiązania z częściami składowymi ani zapotrzebowaniem magazynowym.',
    newSystem: 'Wprowadzono pełne drzewo zestawienia materiałowego BOM (Bill of Materials). System pozwala rozbijać produkt na podzespoły, sprawdzać dostępność części w magazynie oraz generować kalkulacje zapotrzebowania przed montażem.',
    benefit: 'Możliwość precyzyjnego planowania montażu i natychmiastowej weryfikacji, czy na magazynie znajdują się wszystkie niezbędne podzespoły do złożenia partii maszyn.'
  },
  {
    id: 'order-doc-status',
    category: 'products_orders',
    categoryName: 'Produkty i Zamówienia',
    title: 'Weryfikacja kompletności dokumentacji zamówienia',
    tag: 'Zamówienia',
    type: 'NOWOŚĆ',
    version: 'v2.0.0',
    iconName: 'ShoppingCart',
    link: '/orders',
    linkLabel: 'Otwórz moduł Zamówienia',
    oldSystem: 'Zamówienia nie weryfikowały dokumentów towarzyszących zleceniu (kart gwarancyjnych, protokołów odbioru, certyfikatów końcowych).',
    newSystem: 'Zintegrowano analogiczny wskaźnik checkmark w module Zamówień. System sprawdza powiązane z zamówieniem dokumenty techniczne i handlowe, informując o ewentualnych brakach formalnych przed wysyłką.',
    benefit: 'Eliminacja pomyłek i wysyłek urządzeń do odbiorców bez wymaganych prawem protokołów zdawczo-odbiorczych lub kart gwarancyjnych.'
  },
  {
    id: 'order-lifecycle',
    category: 'products_orders',
    categoryName: 'Produkty i Zamówienia',
    title: 'Wizualne etapy realizacji i powiązanie z magazynem',
    tag: 'Zamówienia',
    type: 'ULEPSZENIE',
    version: 'v2.0.0',
    iconName: 'ShoppingCart',
    link: '/orders',
    linkLabel: 'Przejdź do Zamówień',
    oldSystem: 'Statyczny wpis tekstowy w tabeli. Brak powiązania z konkretnymi numerami seryjnymi i partiami pobranymi z magazynu.',
    newSystem: 'Kolorystyczne, czytelne etapy zamówienia (Nowe, W realizacji, Oczekuje na komponenty, W testach, Zrealizowane, Wysłane) wraz z automatyczną rezerwacją i przypisywaniem numerów seryjnych komponentów do zlecenia.',
    benefit: 'Każdy dział w firmie dokładnie widzi aktualny stan realizacji zlecenia, a magazyn ma pełną zgodność ilościową i numerową.'
  },

  // --- KOMUNIKACJA I CZAT ---
  {
    id: 'chat-navbar',
    category: 'communication',
    categoryName: 'Komunikacja i Czat',
    title: 'Zintegrowany Czat Zespołowy w czasie rzeczywistym',
    tag: 'Czat & Navbar',
    type: 'NOWOŚĆ',
    version: 'v2.0.0',
    iconName: 'MessageSquare',
    link: '/',
    linkLabel: 'Dostępny z górnego paska (ikona czatu)',
    oldSystem: 'Całkowity brak wewnętrznego komunikatora w systemie. Pracownicy musieli kontaktować się zewnętrznymi aplikacjami, e-mailem lub telefonicznie.',
    newSystem: 'Wbudowany bezpośrednio w nagłówek panel Czat Zespołu oparty o WebSockets. Umożliwia prowadzenie rozmów na czacie ogólnym firmy oraz prywatne konwersacje 1-na-1 między dowolnymi pracownikami.',
    benefit: 'Błyskawiczna komunikacja między biurem konstrukcyjnym, produkcją, serwisem i zarządem bez konieczności opuszczania Dashboardu.'
  },
  {
    id: 'chat-mentions',
    category: 'communication',
    categoryName: 'Komunikacja i Czat',
    title: 'Wzmianki współpracowników (@użytkownik) z powiadomieniem',
    tag: 'Czat & Navbar',
    type: 'NOWOŚĆ',
    version: 'v2.0.0',
    iconName: 'MessageSquare',
    link: '/',
    linkLabel: 'Użyj wpisując @ na czacie',
    oldSystem: 'Brak możliwości bezpośredniego zaadresowania wiadomości do konkretnej osoby.',
    newSystem: 'Wpisanie znaku @ w oknie wiadomości wyświetla listę podpowiedzi współpracowników. Wysłanie wiadomości z oznaczeniem generuje powiadomienie w systemie oraz wysyła powiadomienie e-mail do oznaczonej osoby.',
    benefit: 'Gwarancja, że kluczowe zapytanie lub uwaga techniczna natychmiast dotrze do właściwego pracownika.'
  },
  {
    id: 'chat-resources',
    category: 'communication',
    categoryName: 'Komunikacja i Czat',
    title: 'Inteligentne odnośniki do obiektów systemowych (#)',
    tag: 'Czat & Navbar',
    type: 'NOWOŚĆ',
    version: 'v2.0.0',
    iconName: 'MessageSquare',
    link: '/',
    linkLabel: 'Użyj wpisując # na czacie',
    oldSystem: 'Ręczne kopiowanie linków z paska przeglądarki lub opisywanie "sprawdź zamówienie nr 24 u klienta X".',
    newSystem: 'Wpisanie znaku # na czacie pozwala wyszukać i wstawić interaktywny odnośnik do dokumentu, produktu, zamówienia, zgłoszenia serwisowego czy klienta prosto w treści wiadomości.',
    benefit: 'Odbiorca wiadomości jednym kliknięciem przechodzi wprost do omawianego rysunku, karty produktu czy protokołu.'
  },
  {
    id: 'chat-clipboard-images',
    category: 'communication',
    categoryName: 'Komunikacja i Czat',
    title: 'Wklejanie zrzutów ekranu ze schowka (Ctrl+V) i pełny podgląd',
    tag: 'Czat & Navbar',
    type: 'NOWOŚĆ',
    version: 'v2.0.0',
    iconName: 'MessageSquare',
    link: '/',
    linkLabel: 'Wklej obraz ze schowka (Ctrl+V)',
    oldSystem: 'Konieczność zapisywania zrzutu ekranu na dysku komputera, odszukiwania pliku i ręcznego załączania.',
    newSystem: 'Wystarczy wcisnąć Ctrl+V w polu wpisywania wiadomości – zrzut ekranu od razu ładuje się do podglądu. Kliknięcie w obraz na czacie otwiera go w pełnoekranowej przeglądarce z opcją powiększania (zoom).',
    benefit: 'Pokazanie problemu technicznego, schematu czy błędu na ekranie zajmuje dosłownie sekundę.'
  },
  {
    id: 'navbar-notes',
    category: 'communication',
    categoryName: 'Komunikacja i Czat',
    title: 'Podręczny Panel Notatek (NotesPanel)',
    tag: 'Notatki & Navbar',
    type: 'NOWOŚĆ',
    version: 'v2.0.0',
    iconName: 'Clock',
    link: '/',
    linkLabel: 'Dostępny z górnego paska (żółta ikona)',
    oldSystem: 'Brak jakiejkolwiek przestrzeni na szybkie notatki w systemie.',
    newSystem: 'Wysuwany z paska podręczny panel notatek osobistych oraz współdzielonych. Obsługuje kolorowanie notatek, przypinanie do góry listy oraz powiadomienia o przypomnieniach.',
    benefit: 'Wygodne miejsce na podręczne parametry techniczne, numery zamówień czy listę zadań do zrobienia bez szukania karteczek na biurku.'
  },

  // --- DOKUMENTY I ISO ---
  {
    id: 'doc-iso-workflow',
    category: 'documents',
    categoryName: 'Dokumenty i ISO',
    title: 'Trójstopniowy obieg jakościowy ISO (Autor ➔ Weryfikator ➔ Zatwierdzający)',
    tag: 'Dokumenty',
    type: 'NOWOŚĆ',
    version: 'v2.0.0',
    iconName: 'FileText',
    link: '/documents',
    linkLabel: 'Otwórz moduł Dokumenty',
    oldSystem: 'Zwykła lista wgranych plików na dysk serwera bez procedury akceptacji. Każdy użytkownik mógł podmienić plik bez czyjejkolwiek wiedzy.',
    newSystem: 'Wdrożono rygorystyczny obieg zgodny z ISO: Autor tworzy nową rewizję ➔ Weryfikator sprawdza merytorycznie i akceptuje/odrzuca z uwagami ➔ Zatwierdzający publikuje dokument do użytku oficjalnego. Automatyczne maile na każdym etapie.',
    benefit: '100% zgodność z procedurami zarządzania jakością ISO i pewność, że na produkcji nikt nie korzysta z niezatwierdzonego schematu.'
  },
  {
    id: 'doc-versioning',
    category: 'documents',
    categoryName: 'Dokumenty i ISO',
    title: 'Automatyczne wersjonowanie rewizji i archiwum wydań',
    tag: 'Dokumenty',
    type: 'NOWOŚĆ',
    version: 'v2.0.0',
    iconName: 'FileText',
    link: '/documents',
    linkLabel: 'Przejdź do Dokumentów',
    oldSystem: 'Pliki nadpisywano ręcznie lub tworzono bałagan w nazwach typu: schemat_v2_poprawiony_ostateczny.pdf.',
    newSystem: 'Każdy dokument posiada ustrukturyzowany numer rewizji (np. Rev 1.0, Rev 1.1). Dostępne jest pełne archiwum historycznych wydań z datą, autorem i możliwością pobrania wcześniejszego pliku.',
    benefit: 'Koniec z bałaganem w wersjach dokumentacji technicznej i pełny rejestr tego, kto i kiedy wprowadził zmiany.'
  },
  {
    id: 'doc-previewer',
    category: 'documents',
    categoryName: 'Dokumenty i ISO',
    title: 'Wbudowana przeglądarka plików PDF, Word (.docx) i obrazów',
    tag: 'Dokumenty',
    type: 'NOWOŚĆ',
    version: 'v2.0.0',
    iconName: 'Eye',
    link: '/documents',
    linkLabel: 'Zobacz podgląd w Dokumentach',
    oldSystem: 'Każdy dokument musiał zostać pobrany na dysk komputera i otwarty w zewnętrznym programie.',
    newSystem: 'Natywny podgląd dokumentów bezpośrednio w oknie przeglądarki – obsługa PDF, dokumentów Word (.docx) z zachowaniem styli oraz plików graficznych.',
    benefit: 'Błyskawiczny wgląd w treść instrukcji i rysunków wykonawczych na każdym stanowisku bez pobierania zbędnych plików.'
  },

  // --- MAGAZYN I KOMPONENTY ---
  {
    id: 'comp-cabinets',
    category: 'inventory',
    categoryName: 'Magazyn i Komponenty',
    title: 'Wirtualna mapa szaf, półek i lokacji magazynowych',
    tag: 'Magazyn',
    type: 'NOWOŚĆ',
    version: 'v2.0.0',
    iconName: 'HardDrive',
    link: '/components',
    linkLabel: 'Otwórz moduł Komponenty',
    oldSystem: 'Płaska lista części bez informacji o tym, w której szafie, na której półce lub w jakim pojemniku dany podzespół fizycznie się znajduje.',
    newSystem: 'Wizualny menedżer magazynu: definiowanie szaf, rzędów i kuwet. Każdy komponent posiada przypisaną dokładną lokalizację fizyczną w magazynie.',
    benefit: 'Każdy pracownik, w tym nowo zatrudniony, w ułamku sekundy odnajdzie potrzebny przekaźnik, złączkę czy procesor.'
  },
  {
    id: 'comp-serials-batches',
    category: 'inventory',
    categoryName: 'Magazyn i Komponenty',
    title: 'Ewidencja partii (Batches) i unikalnych numerów seryjnych',
    tag: 'Magazyn',
    type: 'NOWOŚĆ',
    version: 'v2.0.0',
    iconName: 'HardDrive',
    link: '/components',
    linkLabel: 'Przejdź do Komponentów',
    oldSystem: 'System znał jedynie ogólną liczbę sztuk na stanie. Brak historii dostaw i numerów partii.',
    newSystem: 'Śledzenie numerów partii producenta, dat przyjęcia na magazyn oraz unikalnych numerów seryjnych dla podzespołów o wysokiej wartości lub kluczowym znaczeniu.',
    benefit: 'Gdy dostawca zgłosi wadliwą partię części, w kilka sekund można sprawdzić, w których zmontowanych urządzeniach została ona użyta.'
  },

  // --- OPROGRAMOWANIE I TESTY ---
  {
    id: 'soft-iterations',
    category: 'software_tests',
    categoryName: 'Oprogramowanie i Testy',
    title: 'Dedykowany moduł Oprogramowania i Firmware urządzeń ETA',
    tag: 'Oprogramowanie',
    type: 'NOWOŚĆ',
    version: 'v2.0.0',
    iconName: 'Code',
    link: '/software',
    linkLabel: 'Otwórz moduł Oprogramowanie',
    oldSystem: 'Pliki z wsadami firmware wgrywane były do wspólnego folderu bez podziału na projekty, iteracje czy statusy produkcyjne.',
    newSystem: 'Ustrukturyzowany rejestr oprogramowania sterowników: podział na projekty, wersje stabilne i beta, sumy kontrolne, załączniki binarne oraz formalna ścieżka akceptacji przed wdrożeniem.',
    benefit: 'Całkowita eliminacja ryzyka wgrania nieprzetestowanego lub nieodpowiedniego oprogramowania do sterownika urządzenia.'
  },
  {
    id: 'tests-digital-protocols',
    category: 'software_tests',
    categoryName: 'Oprogramowanie i Testy',
    title: 'Cyfrowe protokoły prób i kontroli jakości (Testy Techniczne)',
    tag: 'Testy',
    type: 'NOWOŚĆ',
    version: 'v2.0.0',
    iconName: 'ClipboardCheck',
    link: '/tests',
    linkLabel: 'Otwórz moduł Testy',
    oldSystem: 'Papierowe karty pomiarowe lub brak ujednoliconego archiwum wyników prób fabrycznych.',
    newSystem: 'Szablony procedur odbiorczych, cyfrowe wypełnianie kart pomiarowych krok po kroku (ZDAŁ / NIE ZDAŁ / WARUNKOWO), załączanie wykresów z oscyloskopu i generowanie protokołów.',
    benefit: 'Elektroniczne archiwum każdego testu wyrobu gotowego, gotowe do natychmiastowego przedstawienia klientowi lub audytorowi ISO.'
  },

  // --- PLANOWANIE I HARMONOGRAMY ---
  {
    id: 'plan-gantt',
    category: 'planning',
    categoryName: 'Planowanie i Czas',
    title: 'Interaktywne Harmonogramy Gantt',
    tag: 'Gantt',
    type: 'NOWOŚĆ',
    version: 'v2.0.0',
    iconName: 'CalendarDays',
    link: '/gantt',
    linkLabel: 'Otwórz Wykresy Gantta',
    oldSystem: 'Brak jakiegokolwiek narzędzia do harmonogramowania projektów w starym systemie.',
    newSystem: 'Dynamiczny wykres Gantta z osią czasu, podziałem na zadania i etapy, łączeniem relacji (zależności Finish-to-Start) oraz śledzeniem postępu realizacji w procentach.',
    benefit: 'Wizualna kontrola nad złożonymi projektami badawczo-rozwojowymi i zleceniami o długim cyklu produkcyjnym.'
  },
  {
    id: 'plan-calendar',
    category: 'planning',
    categoryName: 'Planowanie i Czas',
    title: 'Centralny Kalendarz Zdarzeń Firmowych',
    tag: 'Kalendarz',
    type: 'NOWOŚĆ',
    version: 'v2.0.0',
    iconName: 'Calendar',
    link: '/calendar',
    linkLabel: 'Otwórz Centralny Kalendarz',
    oldSystem: 'Brak wspólnego kalendarza firmowego w systemie.',
    newSystem: 'Współdzielony kalendarz z widokami miesięcznymi, tygodniowymi i agendą: rejestracja odbiorów technicznych, wizyt klientów, wyjazdów serwisowych i urlopów z powiadomieniami.',
    benefit: 'Cały zespół ma spójny podgląd kluczowych terminów i wydarzeń w firmie.'
  },

  // --- SERWER I POCZTA ---
  {
    id: 'server-imap-quota',
    category: 'server_email',
    categoryName: 'Serwer i Poczta',
    title: 'Monitoring zajętości skrzynki pocztowej w czasie rzeczywistym (IMAP Quota)',
    tag: 'Serwer & Poczta',
    type: 'NOWOŚĆ',
    version: 'v2.0.2',
    iconName: 'Server',
    link: '/server',
    linkLabel: 'Zobacz status w module Serwer',
    oldSystem: 'Brak jakichkolwiek informacji o stanie skrzynki pocztowej. Zdarzało się, że skrzynka po przekroczeniu 500 MB blokowała przychodzące i wychodzące maile.',
    newSystem: 'Wdrożono bezpośrednie zapytanie IMAP Quota do serwera pocztowego imap.iq.pl. System na bieżąco odczytuje zużycie w KiB/MB, prezentuje kolorowy wskaźnik procentowy zapełnienia oraz dedykowaną kartę parametrów na stronie /server.',
    benefit: 'Ciągła kontrola nad przestrzenią poczty firmowej i wyeliminowanie ryzyka zablokowania powiadomień przez przepełnienie konta.'
  },

  // --- ADMINISTRACJA I BEZPIECZEŃSTWO ---
  {
    id: 'admin-email-logs',
    category: 'admin',
    categoryName: 'Administracja i Bezpieczeństwo',
    title: 'Dziennik E-mail ze śledzeniem dostarczenia, otwarć i kliknięć',
    tag: 'Panel Admina',
    type: 'NOWOŚĆ',
    version: 'v2.0.2',
    iconName: 'Shield',
    link: '/admin',
    linkLabel: 'Otwórz Dziennik E-mail w Panelu Admina',
    oldSystem: 'E-maile wysyłano "w ciemno". Nie było wiadomo, czy wiadomość dotarła do odbiorcy, czy został wprowadzony błędny adres, ani czy ktokolwiek ją przeczytał.',
    newSystem: 'Pełny rejestr każdego maila w Panelu Administratora (odbiorca, moduł, status, treść błędu). Wykrywanie otwarcia e-maila (piksel śledzący) oraz rejestracja kliknięć w odnośniki weryfikacyjne.',
    benefit: 'Pewność w kwestiach formalnych – dowód na to, czy powiadomienie o zmianie statusu dokumentu dotarło i zostało odczytane przez odbiorcę.'
  },
  {
    id: 'admin-diagnostics',
    category: 'admin',
    categoryName: 'Administracja i Bezpieczeństwo',
    title: 'Centrum Diagnostyki i Rejestr Błędów Klienta z paginacją',
    tag: 'Panel Admina',
    type: 'ULEPSZENIE',
    version: 'v2.0.1',
    iconName: 'Shield',
    link: '/admin',
    linkLabel: 'Przejdź do Diagnostyki w Panelu Admina',
    oldSystem: 'Błędy użytkowników znikały w konsoli ich przeglądarek. Administrator nie wiedział o problemach, dopóki pracownik sam nie zadzwonił ze skargą.',
    newSystem: 'Automatyczne rejestrowanie błędów frontendowych w bazie danych. Wygodna tabela z podziałem na strony (5, 10, 25, 50, 100 wpisów), wyszukiwarką oraz przyciskiem bezpiecznego czyszczenia historii.',
    benefit: 'Błyskawiczne wykrywanie i usuwanie problemów technicznych, zanim wpłyną one na pracę całego zespołu.'
  },

  // --- WYGLĄD I PERSONALIZACJA ---
  {
    id: 'ui-dark-mode',
    category: 'ui_settings',
    categoryName: 'Wygląd i Personalizacja',
    title: 'Ciemny Motyw (Dark Mode) i Jasny Motyw (Light Mode)',
    tag: 'Interfejs',
    type: 'NOWOŚĆ',
    version: 'v2.0.0',
    iconName: 'Palette',
    link: '/settings',
    linkLabel: 'Zmień motyw w Ustawieniach',
    oldSystem: 'Przestarzały, sztywny jasny motyw sprzed lat, męczący wzrok przy wielogodzinnej pracy wieczorami lub na halach.',
    newSystem: 'Profesjonalny, dopracowany ciemny motyw z harmonijną paletą barw oraz elegancki motyw jasny. Przełączanie jednym kliknięciem z paska górnego z zapamiętywaniem w profilu.',
    benefit: 'Mniejsze zmęczenie oczu, nowoczesny wygląd i komfortowa praca o każdej porze dnia.'
  }
];

const CATEGORIES = [
  { id: 'all', name: 'Wszystkie zmiany', icon: Layers },
  { id: 'products_orders', name: 'Produkty i Zamówienia', icon: Package },
  { id: 'communication', name: 'Komunikacja i Czat', icon: MessageSquare },
  { id: 'documents', name: 'Dokumenty i ISO', icon: FileText },
  { id: 'inventory', name: 'Magazyn i Części', icon: HardDrive },
  { id: 'software_tests', name: 'Oprogramowanie i Testy', icon: Code },
  { id: 'planning', name: 'Planowanie i Kalendarz', icon: CalendarDays },
  { id: 'server_email', name: 'Serwer i Poczta', icon: Server },
  { id: 'admin', name: 'Administracja i Bezpieczeństwo', icon: Shield },
  { id: 'ui_settings', name: 'Wygląd i Dostępność', icon: Palette },
];

const ICON_MAP = {
  Package,
  ShoppingCart,
  MessageSquare,
  FileText,
  HardDrive,
  Code,
  ClipboardCheck,
  CalendarDays,
  Calendar,
  Server,
  Shield,
  Palette,
  Clock,
  Eye,
  Sparkles,
  Zap,
  Info
};

const LOCAL_STORAGE_KEY = 'eta_custom_changelog_items_v2';

const ChangelogPage = () => {
  const { user } = useAuthStore();
  const isAdmin = Boolean(user && (user.is_admin === true || user.is_admin === 1 || user.role === 'admin'));
  const [activeCategory, setActiveCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [customItems, setCustomItems] = useState([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Formularz dodawania nowej pozycji
  const [newItemData, setNewItemData] = useState({
    title: '',
    category: 'documents',
    type: 'PLANOWANE',
    version: 'v2.1.0 (Wkrótce)',
    tag: 'Dokumenty',
    old_system: '',
    new_system: '',
    benefit: ''
  });

  // Pobieranie wpisów z API lub localStorage
  useEffect(() => {
    const fetchCustomItems = async () => {
      try {
        const { data } = await axios.get(`${API_URL}/changelog`, {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
        });
        if (Array.isArray(data) && data.length > 0) {
          setCustomItems(data);
          localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(data));
          return;
        }
      } catch (err) {
        // Fallback do localStorage
      }
      try {
        const local = localStorage.getItem(LOCAL_STORAGE_KEY);
        if (local) setCustomItems(JSON.parse(local));
      } catch (e) {}
    };

    fetchCustomItems();
  }, []);

  // Łączenie wbudowanych wpisów ze stworzonymi przez użytkowników
  const allItems = useMemo(() => {
    const formattedCustom = customItems.map((ci) => ({
      id: `custom-${ci.id}`,
      dbId: ci.id,
      category: ci.category || 'documents',
      categoryName: ci.category_name || 'Dokumenty',
      title: ci.title,
      tag: ci.tag || 'Wpis',
      type: ci.type || 'NOWOŚĆ',
      version: ci.version || 'v2.1.0',
      iconName: 'Sparkles',
      oldSystem: ci.old_system || 'Brak wcześniejszego opisu',
      newSystem: ci.new_system,
      benefit: ci.benefit || 'Usprawnienie procesu',
      authorName: ci.author_name,
      isCustom: true
    }));
    return [...formattedCustom, ...DEFAULT_CHANGELOG_ITEMS];
  }, [customItems]);

  const filteredItems = useMemo(() => {
    return allItems.filter((item) => {
      const matchesCategory = activeCategory === 'all' || item.category === activeCategory;
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.tag.toLowerCase().includes(q) ||
        item.newSystem.toLowerCase().includes(q) ||
        item.oldSystem.toLowerCase().includes(q) ||
        (item.version && item.version.toLowerCase().includes(q)) ||
        item.benefit.toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [allItems, activeCategory, searchQuery]);

  // Obsługa dodania nowego wpisu (Tylko Administrator)
  const handleCreateItem = async (e) => {
    e.preventDefault();
    if (!isAdmin) {
      return toast.error('Tylko administrator może dodawać pozycje do Co nowego');
    }
    if (!newItemData.title.trim() || !newItemData.new_system.trim()) {
      return toast.error('Podaj tytuł i opis zmiany');
    }

    setIsSubmitting(true);
    const categoryObj = CATEGORIES.find(c => c.id === newItemData.category) || { name: 'Inne' };

    try {
      let created = null;
      try {
        const { data } = await axios.post(`${API_URL}/changelog`, {
          ...newItemData,
          category_name: categoryObj.name
        }, {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
        });
        created = data;
      } catch (apiErr) {
        if (apiErr?.response?.status === 403) {
          toast.error('Brak uprawnień. Tylko administrator może dodawać wpisy.');
          setIsSubmitting(false);
          return;
        }
        // Fallback offline dla administratora w razie braku połączenia z bazą
        created = {
          id: Date.now(),
          ...newItemData,
          category_name: categoryObj.name,
          author_name: user?.full_name || user?.username || 'Administrator',
          createdAt: new Date().toISOString()
        };
      }

      const updated = [created, ...customItems];
      setCustomItems(updated);
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updated));

      toast.success('Dodano nową pozycję do dziennika zmian!');
      setIsModalOpen(false);
      setNewItemData({
        title: '',
        category: 'documents',
        type: 'PLANOWANE',
        version: 'v2.1.0 (Wkrótce)',
        tag: 'Dokumenty',
        old_system: '',
        new_system: '',
        benefit: ''
      });
    } catch (err) {
      toast.error('Błąd zapisu pozycji');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Obsługa usunięcia wpisu (Tylko Administrator)
  const handleDeleteCustomItem = async (dbId) => {
    if (!isAdmin) {
      return toast.error('Tylko administrator może usuwać pozycje z Co nowego');
    }
    if (!window.confirm('Czy na pewno chcesz usunąć ten wpis z dziennika zmian?')) return;
    try {
      try {
        await axios.delete(`${API_URL}/changelog/${dbId}`, {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
        });
      } catch (e) {
        if (e?.response?.status === 403) {
          toast.error('Brak uprawnień administratora');
          return;
        }
      }

      const updated = customItems.filter(i => i.id !== dbId);
      setCustomItems(updated);
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updated));
      toast.success('Usunięto wpis');
    } catch (err) {
      toast.error('Błąd usuwania');
    }
  };

  return (
    <div className="space-y-8 pb-16">
      {/* VIBRANT HERO HEADER (POPPRZEDNI BOGATY WYGLĄD) */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-primary-500 via-primary-600 to-orange-700 text-white p-8 sm:p-10 shadow-xl">
        <div className="absolute -right-10 -bottom-10 opacity-15 pointer-events-none">
          <Sparkles size={360} />
        </div>

        <div className="relative z-10 max-w-4xl space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/20 backdrop-blur-md text-xs font-bold tracking-wide uppercase">
              <Sparkles size={14} className="text-yellow-300" />
              <span>Dziennik Zmian & Aktualizacji • Wydanie v2.0</span>
            </div>

            {isAdmin && (
              <button
                onClick={() => setIsModalOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white text-primary-700 hover:bg-neutral-100 font-bold text-xs shadow-md transition-transform active:scale-95"
              >
                <Plus size={16} className="text-primary-600" />
                <span>+ Dodaj wpis / aktualizację</span>
              </button>
            )}
          </div>

          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
            Co nowego w Dashboard ETA
          </h1>

          <p className="text-white/90 text-sm sm:text-base leading-relaxed max-w-2xl">
            Pełne, szczegółowe porównanie wszystkich nowych modułów, usprawnień i automatyzacji wdrożonych w systemie w relacji do starszej wersji.
            {isAdmin && ' Jako administrator możesz dodawać nowe pozycje lub planowane poprawki.'}
          </p>

          <div className="pt-2 flex flex-wrap gap-3 text-xs font-semibold">
            <div className="flex items-center gap-2 bg-black/25 px-3 py-1.5 rounded-lg border border-white/10 backdrop-blur-sm">
              <CheckCircle2 size={16} className="text-emerald-300" />
              <span>{allItems.length} udokumentowanych pozycji</span>
            </div>
            <div className="flex items-center gap-2 bg-black/25 px-3 py-1.5 rounded-lg border border-white/10 backdrop-blur-sm">
              <Zap size={16} className="text-yellow-300" />
              <span>100% Czas Rzeczywisty (WebSockets)</span>
            </div>
            <div className="flex items-center gap-2 bg-black/25 px-3 py-1.5 rounded-lg border border-white/10 backdrop-blur-sm">
              <Flame size={16} className="text-orange-300" />
              <span>Architektura SPA (React 19 + Node.js)</span>
            </div>
          </div>
        </div>
      </div>

      {/* FILTER TOOLBAR & SEARCH */}
      <div className="bg-white dark:bg-neutral-800 rounded-xl p-4 border border-neutral-200 dark:border-neutral-700 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtruj wpisy (np. czat, dokumentacja, BOM, planowane)..."
              className="w-full pl-9 pr-4 py-2 text-sm rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 focus:outline-none focus:ring-2 focus:ring-primary-500 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
              >
                Wyczyść
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs text-neutral-500 self-end sm:self-auto font-medium">
            <span>Wyświetlono: <strong className="text-neutral-800 dark:text-neutral-200">{filteredItems.length}</strong> z {allItems.length}</span>
          </div>
        </div>

        {/* Category Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 custom-scrollbar">
          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const count = cat.id === 'all'
              ? allItems.length
              : allItems.filter((i) => i.category === cat.id).length;
            const isActive = activeCategory === cat.id;

            return (
              <button
                key={cat.id}
                onClick={() => setActiveCategory(cat.id)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
                  isActive
                    ? 'bg-primary-500 text-white shadow-sm'
                    : 'bg-neutral-100 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700 hover:text-neutral-900 dark:hover:text-neutral-100'
                }`}
              >
                <Icon size={14} />
                <span>{cat.name}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                    isActive ? 'bg-white/30 text-white' : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ITEMS LIST (BOGATE KARTY PORÓWNAWCZE) */}
      <div className="space-y-5">
        {filteredItems.length === 0 ? (
          <div className="text-center py-16 bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700">
            <Search size={40} className="mx-auto text-neutral-400 mb-3" />
            <h3 className="text-base font-semibold text-neutral-800 dark:text-neutral-200">Brak pozycji spełniających kryteria</h3>
            <p className="text-xs text-neutral-500 mt-1">Zmień frazę wyszukiwania lub dodaj własny wpis przyciskiem powyżej.</p>
            <button
              onClick={() => { setSearchQuery(''); setActiveCategory('all'); }}
              className="mt-4 px-4 py-2 text-xs font-semibold bg-primary-50 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400 rounded-lg hover:bg-primary-100 transition-colors"
            >
              Pokaż wszystkie pozycje
            </button>
          </div>
        ) : (
          filteredItems.map((item, index) => {
            const Icon = ICON_MAP[item.iconName] || Sparkles;
            const isPlan = item.type === 'PLANOWANE';

            return (
              <motion.div
                key={item.id}
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: index * 0.02 }}
                className={`bg-white dark:bg-neutral-800 rounded-xl border shadow-sm hover:shadow-md transition-shadow overflow-hidden ${
                  item.isCustom
                    ? 'border-primary-300 dark:border-primary-800/80 ring-1 ring-primary-500/10'
                    : 'border-neutral-200 dark:border-neutral-700'
                }`}
              >
                {/* Header */}
                <div className="p-5 border-b border-neutral-100 dark:border-neutral-700/60 flex flex-wrap items-center justify-between gap-3 bg-neutral-50/60 dark:bg-neutral-800/40">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-primary-100 dark:bg-primary-900/40 text-primary-600 dark:text-primary-400 flex items-center justify-center flex-shrink-0 font-bold">
                      <Icon size={20} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-neutral-200 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300">
                          {item.tag}
                        </span>
                        <span
                          className={`text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                            isPlan
                              ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 border border-amber-300/40'
                              : item.type === 'NOWOŚĆ'
                              ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300 border border-emerald-300/40'
                              : 'bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-300 border border-blue-300/40'
                          }`}
                        >
                          {item.type}
                        </span>
                        {item.version && (
                          <span className="text-[10px] font-semibold text-neutral-500 dark:text-neutral-400">
                            • {item.version}
                          </span>
                        )}
                        {item.isCustom && (
                          <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-primary-50 dark:bg-primary-950/40 text-primary-700 dark:text-primary-300 border border-primary-300 dark:border-primary-800">
                            Wpis użytkownika {item.authorName ? `(${item.authorName})` : ''}
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100 mt-1">
                        {item.title}
                      </h3>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {item.link && (
                      <Link
                        to={item.link}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-neutral-100 dark:bg-neutral-700 hover:bg-primary-50 hover:text-primary-600 dark:hover:bg-primary-900/30 dark:hover:text-primary-400 text-neutral-700 dark:text-neutral-200 transition-colors"
                      >
                        <span>{item.linkLabel}</span>
                        <ArrowRight size={13} />
                      </Link>
                    )}

                    {isAdmin && item.isCustom && (
                      <button
                        onClick={() => handleDeleteCustomItem(item.dbId)}
                        className="p-1.5 text-neutral-400 hover:text-red-500 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                        title="Usuń wpis (tylko administrator)"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Porównanie Stary vs Nowy */}
                <div className="p-5 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Poprzednio */}
                    <div className="rounded-lg p-3.5 bg-red-50/70 dark:bg-red-950/20 border border-red-200/70 dark:border-red-900/40">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-red-700 dark:text-red-400 mb-1.5 uppercase tracking-wide">
                        <XCircle size={14} />
                        <span>W starym systemie (Poprzednio)</span>
                      </div>
                      <p className="text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed">
                        {item.oldSystem || 'Brak powiązania / konieczność ręcznych działań'}
                      </p>
                    </div>

                    {/* Obecnie / Nowe rozwiązanie */}
                    <div className="rounded-lg p-3.5 bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-900/40">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 mb-1.5 uppercase tracking-wide">
                        <CheckCircle2 size={14} />
                        <span>W nowym Dashboardzie ETA (Obecnie)</span>
                      </div>
                      <p className="text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed font-medium">
                        {item.newSystem}
                      </p>
                    </div>
                  </div>

                  {/* Korzyść w praktyce */}
                  {item.benefit && (
                    <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-900/40 text-xs">
                      <Info size={16} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <strong className="text-amber-900 dark:text-amber-300 font-semibold">
                          Praktyczna korzyść dla pracownika:{' '}
                        </strong>
                        <span className="text-neutral-700 dark:text-neutral-300">
                          {item.benefit}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            );
          })
        )}
      </div>

      {/* SZCZEGÓŁOWY OPIS TECHNOLOGICZNY (NOWY VS POPRZEDNI STOS TECHNOLOGICZNY) */}
      <div className="bg-white dark:bg-neutral-800 rounded-2xl p-6 sm:p-8 border border-neutral-200 dark:border-neutral-700 shadow-sm space-y-6">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-300">
            <Cpu size={14} />
            <span>Specyfikacja Architektoniczna</span>
          </div>
          <h2 className="text-2xl font-extrabold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
            <span>Stos Technologiczny: Poprzedni Dashboard vs Nowy Dashboard ETA</span>
          </h2>
          <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400">
            Szczegółowe zestawienie komponentów programistycznych, bazodanowych i sieciowych użytych w nowym systemie.
          </p>
        </div>

        {/* 6 Kluczowych Filarów Technologicznych */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {/* 1. Frontend */}
          <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700/80 space-y-2.5 shadow-xs">
            <div className="flex items-center gap-2 text-primary-600 dark:text-primary-400 font-bold text-sm">
              <LayoutGrid size={18} />
              <span>Warstwa Prezentacji (Frontend)</span>
            </div>
            <div className="text-xs space-y-2">
              <div className="p-2.5 rounded-lg bg-red-50/70 dark:bg-red-950/30 border border-red-200/60 dark:border-red-900/40">
                <strong className="text-red-700 dark:text-red-400 block text-[11px] uppercase tracking-wider mb-0.5 font-bold">Poprzednio:</strong>
                <span className="text-neutral-600 dark:text-neutral-300 leading-relaxed">
                  Monolityczne pliki PHP ze skryptami wymieszanymi z HTML, brak reaktywności, pełne przeładowywanie strony (biały ekran) przy każdym kliknięciu.
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-900/40">
                <strong className="text-emerald-700 dark:text-emerald-400 block text-[11px] uppercase tracking-wider mb-0.5 font-bold">Obecnie (Nowy Dashboard):</strong>
                <span className="text-neutral-800 dark:text-neutral-200 font-medium leading-relaxed">
                  <strong className="text-neutral-900 dark:text-white font-bold">React 19 + Vite + Tailwind CSS + Framer Motion</strong>. Płynna architektura SPA, wirtualny DOM, natychmiastowy routing po stronie klienta, zunifikowane tokeny kolorystyczne, pełny Dark Mode.
                </span>
              </div>
            </div>
          </div>

          {/* 2. Komunikacja */}
          <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700/80 space-y-2.5 shadow-xs">
            <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 font-bold text-sm">
              <Radio size={18} />
              <span>Komunikacja Czasu Rzeczywistego</span>
            </div>
            <div className="text-xs space-y-2">
              <div className="p-2.5 rounded-lg bg-red-50/70 dark:bg-red-950/30 border border-red-200/60 dark:border-red-900/40">
                <strong className="text-red-700 dark:text-red-400 block text-[11px] uppercase tracking-wider mb-0.5 font-bold">Poprzednio:</strong>
                <span className="text-neutral-600 dark:text-neutral-300 leading-relaxed">
                  Wyłącznie synchroniczne zapytania HTTP GET/POST. Brak jakiejkolwiek wymiany danych na żywo bez ponownego załadowania strony.
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-900/40">
                <strong className="text-emerald-700 dark:text-emerald-400 block text-[11px] uppercase tracking-wider mb-0.5 font-bold">Obecnie (Nowy Dashboard):</strong>
                <span className="text-neutral-800 dark:text-neutral-200 font-medium leading-relaxed">
                  <strong className="text-neutral-900 dark:text-white font-bold">WebSockets (Socket.io) + REST API (Axios)</strong>. Dwukierunkowa transmisja Full-Duplex umożliwiająca działanie czatu zespołowego, statusów obecności oraz powiadomień w ułamku sekundy.
                </span>
              </div>
            </div>
          </div>

          {/* 3. Backend */}
          <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700/80 space-y-2.5 shadow-xs">
            <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-bold text-sm">
              <Zap size={18} />
              <span>Silnik Backendowy & Logika</span>
            </div>
            <div className="text-xs space-y-2">
              <div className="p-2.5 rounded-lg bg-red-50/70 dark:bg-red-950/30 border border-red-200/60 dark:border-red-900/40">
                <strong className="text-red-700 dark:text-red-400 block text-[11px] uppercase tracking-wider mb-0.5 font-bold">Poprzednio:</strong>
                <span className="text-neutral-600 dark:text-neutral-300 leading-relaxed">
                  Proceduralny PHP 5.6/7.0, bezpośrednie zapytania SQL rozsiane w plikach widoków, brak middleware, brak asynchroniczności.
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-900/40">
                <strong className="text-emerald-700 dark:text-emerald-400 block text-[11px] uppercase tracking-wider mb-0.5 font-bold">Obecnie (Nowy Dashboard):</strong>
                <span className="text-neutral-800 dark:text-neutral-200 font-medium leading-relaxed">
                  <strong className="text-neutral-900 dark:text-white font-bold">Node.js 20+ LTS + Express.js + Sequelize ORM</strong>. Architektura modułowa ES Modules, asynchroniczna pętla zdarzeń Non-blocking I/O, middleware autoryzacji oraz scentralizowana obsługa błędów.
                </span>
              </div>
            </div>
          </div>

          {/* 4. Baza Danych */}
          <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700/80 space-y-2.5 shadow-xs">
            <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-bold text-sm">
              <Database size={18} />
              <span>Baza Danych & Relacyjność</span>
            </div>
            <div className="text-xs space-y-2">
              <div className="p-2.5 rounded-lg bg-red-50/70 dark:bg-red-950/30 border border-red-200/60 dark:border-red-900/40">
                <strong className="text-red-700 dark:text-red-400 block text-[11px] uppercase tracking-wider mb-0.5 font-bold">Poprzednio:</strong>
                <span className="text-neutral-600 dark:text-neutral-300 leading-relaxed">
                  Tabele MyISAM bez ścisłych kluczy obcych i spójności referencyjnej, podatne na osierocone rekordy i brak transakcji.
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-900/40">
                <strong className="text-emerald-700 dark:text-emerald-400 block text-[11px] uppercase tracking-wider mb-0.5 font-bold">Obecnie (Nowy Dashboard):</strong>
                <span className="text-neutral-800 dark:text-neutral-200 font-medium leading-relaxed">
                  <strong className="text-neutral-900 dark:text-white font-bold">MySQL (InnoDB) z modelami Sequelize</strong>. Klucze obce (Foreign Keys), kaskadowe usuwanie (CASCADE), automatyczne indeksy i pełna integralność relacji między dokumentami, produktami a magazynem.
                </span>
              </div>
            </div>
          </div>

          {/* 5. Bezpieczeństwo */}
          <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700/80 space-y-2.5 shadow-xs">
            <div className="flex items-center gap-2 text-violet-600 dark:text-violet-400 font-bold text-sm">
              <Lock size={18} />
              <span>Autoryzacja & Uprawnienia (RBAC)</span>
            </div>
            <div className="text-xs space-y-2">
              <div className="p-2.5 rounded-lg bg-red-50/70 dark:bg-red-950/30 border border-red-200/60 dark:border-red-900/40">
                <strong className="text-red-700 dark:text-red-400 block text-[11px] uppercase tracking-wider mb-0.5 font-bold">Poprzednio:</strong>
                <span className="text-neutral-600 dark:text-neutral-300 leading-relaxed">
                  Sesje PHP zapisywane na dysku serwera, brak granularnych ról, hasła bez bezpiecznego hashowania.
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-900/40">
                <strong className="text-emerald-700 dark:text-emerald-400 block text-[11px] uppercase tracking-wider mb-0.5 font-bold">Obecnie (Nowy Dashboard):</strong>
                <span className="text-neutral-800 dark:text-neutral-200 font-medium leading-relaxed">
                  <strong className="text-neutral-900 dark:text-white font-bold">JWT (JSON Web Tokens) + bcrypt (salt rounds)</strong>. Role-Based Access Control z uprawnieniami per moduł (Read/Write/Delete), nieusuwalny AuditLog oraz tryb konserwacji.
                </span>
              </div>
            </div>
          </div>

          {/* 6. Poczta i Usługi */}
          <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700/80 space-y-2.5 shadow-xs">
            <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 font-bold text-sm">
              <Mail size={18} />
              <span>Poczta & Usługi Serwerowe</span>
            </div>
            <div className="text-xs space-y-2">
              <div className="p-2.5 rounded-lg bg-red-50/70 dark:bg-red-950/30 border border-red-200/60 dark:border-red-900/40">
                <strong className="text-red-700 dark:text-red-400 block text-[11px] uppercase tracking-wider mb-0.5 font-bold">Poprzednio:</strong>
                <span className="text-neutral-600 dark:text-neutral-300 leading-relaxed">
                  Podstawowa funkcja mail() bez logowania, brak monitoringu pojemności skrzynki i ryzyko przepełnienia.
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-900/40">
                <strong className="text-emerald-700 dark:text-emerald-400 block text-[11px] uppercase tracking-wider mb-0.5 font-bold">Obecnie (Nowy Dashboard):</strong>
                <span className="text-neutral-800 dark:text-neutral-200 font-medium leading-relaxed">
                  <strong className="text-neutral-900 dark:text-white font-bold">Nodemailer SSL (Port 465) + IMAP Quota + Piksel Śledzący</strong>. Asynchroniczna wysyłka w tle, automatyczny odczyt zajętości skrzynki imap.iq.pl oraz rejestr otwarć i kliknięć.
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* MODAL DODAWANIA NOWEGO WPISU (Dostępny wyłącznie dla Administratora) */}
      <AnimatePresence>
        {isAdmin && isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-2xl max-w-xl w-full overflow-hidden"
            >
              <div className="p-5 border-b border-neutral-100 dark:border-neutral-700 flex items-center justify-between bg-neutral-50 dark:bg-neutral-800">
                <div className="flex items-center gap-2">
                  <Plus className="text-primary-600" size={18} />
                  <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                    Dodaj pozycję do dziennika zmian
                  </h3>
                </div>
                <button
                  onClick={() => setIsModalOpen(false)}
                  className="p-1 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleCreateItem} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto custom-scrollbar text-xs">
                <div>
                  <label className="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Tytuł pozycji / zmiany *
                  </label>
                  <input
                    type="text"
                    required
                    value={newItemData.title}
                    onChange={(e) => setNewItemData({ ...newItemData, title: e.target.value })}
                    placeholder="np. Usprawnienie wprowadzania dokumentacji technicznej"
                    className="w-full px-3 py-2 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 focus:outline-none focus:ring-2 focus:ring-primary-500 text-neutral-900 dark:text-neutral-100"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                      Kategoria / Moduł
                    </label>
                    <select
                      value={newItemData.category}
                      onChange={(e) => {
                        const cat = CATEGORIES.find(c => c.id === e.target.value);
                        setNewItemData({
                          ...newItemData,
                          category: e.target.value,
                          tag: cat ? cat.name.split(' ')[0] : 'System'
                        });
                      }}
                      className="w-full px-3 py-2 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 focus:outline-none focus:ring-2 focus:ring-primary-500 text-neutral-900 dark:text-neutral-100"
                    >
                      <option value="documents">Dokumenty i ISO</option>
                      <option value="products_orders">Produkty i Zamówienia</option>
                      <option value="communication">Komunikacja i Czat</option>
                      <option value="inventory">Magazyn i Części</option>
                      <option value="software_tests">Oprogramowanie i Testy</option>
                      <option value="planning">Planowanie i Kalendarz</option>
                      <option value="server_email">Serwer i Poczta</option>
                      <option value="admin">Administracja</option>
                      <option value="ui_settings">Wygląd i Ergonomia</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                      Typ wpisu
                    </label>
                    <select
                      value={newItemData.type}
                      onChange={(e) => setNewItemData({ ...newItemData, type: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 focus:outline-none focus:ring-2 focus:ring-primary-500 text-neutral-900 dark:text-neutral-100"
                    >
                      <option value="PLANOWANE">Planowane (Wkrótce)</option>
                      <option value="NOWOŚĆ">Nowość</option>
                      <option value="POPRAWKA">Poprawka (Fix)</option>
                      <option value="ULEPSZENIE">Ulepszenie</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                      Wersja / Termin
                    </label>
                    <input
                      type="text"
                      value={newItemData.version}
                      onChange={(e) => setNewItemData({ ...newItemData, version: e.target.value })}
                      placeholder="np. v2.1.0 (Planowane jutro)"
                      className="w-full px-3 py-2 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 focus:outline-none focus:ring-2 focus:ring-primary-500 text-neutral-900 dark:text-neutral-100"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                      Etykieta (Tag)
                    </label>
                    <input
                      type="text"
                      value={newItemData.tag}
                      onChange={(e) => setNewItemData({ ...newItemData, tag: e.target.value })}
                      placeholder="np. Dokumenty, Czat, Magazyn"
                      className="w-full px-3 py-2 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 focus:outline-none focus:ring-2 focus:ring-primary-500 text-neutral-900 dark:text-neutral-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    W starym systemie / Jak było wcześniej (Opcjonalnie)
                  </label>
                  <textarea
                    rows={2}
                    value={newItemData.old_system}
                    onChange={(e) => setNewItemData({ ...newItemData, old_system: e.target.value })}
                    placeholder="np. Konieczność ręcznego wgrywania każdego załącznika pojedynczo i brak automatycznego przypisywania..."
                    className="w-full px-3 py-2 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 focus:outline-none focus:ring-2 focus:ring-primary-500 text-neutral-900 dark:text-neutral-100"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    W nowym Dashboardzie / Co zostało lub zostanie zrobione *
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={newItemData.new_system}
                    onChange={(e) => setNewItemData({ ...newItemData, new_system: e.target.value })}
                    placeholder="np. Dodano masowy import plików (Drag & Drop) z automatycznym łączeniem z wybranym produktem lub zamówieniem..."
                    className="w-full px-3 py-2 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 focus:outline-none focus:ring-2 focus:ring-primary-500 text-neutral-900 dark:text-neutral-100"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Praktyczna korzyść dla pracownika (Opcjonalnie)
                  </label>
                  <input
                    type="text"
                    value={newItemData.benefit}
                    onChange={(e) => setNewItemData({ ...newItemData, benefit: e.target.value })}
                    placeholder="np. Oszczędność czasu przy dodawaniu kompletów DTR i eliminacja błędów w załącznikach."
                    className="w-full px-3 py-2 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 focus:outline-none focus:ring-2 focus:ring-primary-500 text-neutral-900 dark:text-neutral-100"
                  />
                </div>

                <div className="pt-3 flex items-center justify-end gap-2 border-t border-neutral-100 dark:border-neutral-700">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2 rounded-lg text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 font-semibold"
                  >
                    Anuluj
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-5 py-2 rounded-lg bg-primary-600 hover:bg-primary-700 text-white font-bold shadow-sm transition-colors"
                  >
                    {isSubmitting ? 'Zapisywanie...' : 'Zapisz pozycję'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default ChangelogPage;
