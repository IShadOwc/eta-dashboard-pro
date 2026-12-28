import { fmtD, formatUserName } from './common';

export const PRODUCT_OUTSIDE_ETA_FLAG = 'Produkt spoza bazy ETA (do uzupełnienia później)';

export const hasProductOutsideEtaBypass = (t) => {
  const flags = t?.flags || t?.aux_flags || [];
  return Array.isArray(flags) && flags.includes(PRODUCT_OUTSIDE_ETA_FLAG);
};

export const normalizeTicketData = (t) => {
  if (!t) return null;
  const rawDevices =
    t.devices ||
    (t.ticketDevices ? t.ticketDevices.map((td) => td?.device).filter(Boolean) : []) ||
    (t.primaryDevice ? [t.primaryDevice] : []);
  const devices = Array.isArray(rawDevices) ? rawDevices : [];
  const events = Array.isArray(t.events) ? t.events : [];
  const tasks = Array.isArray(t.tasks) ? t.tasks : [];
  const timers = Array.isArray(t.timers) ? t.timers : [];
  const attachments = Array.isArray(t.attachments) ? t.attachments : [];
  const drafts = Array.isArray(t.drafts) ? t.drafts : [];
  const audit = Array.isArray(t.audit) ? t.audit : [];
  const component_swaps = Array.isArray(t.component_swaps) ? t.component_swaps : [];

  return {
    ...t,
    devices,
    events,
    tasks,
    timers,
    attachments,
    drafts,
    audit,
    component_swaps
  };
};

export const getTicketPeopleLabels = (t, meta) => {
  if (!t) return { ownersLabel: 'brak', coordinatorsLabel: 'brak' };
  const ownersList =
    t.owners && t.owners.length > 0
      ? t.owners
      : Array.isArray(t.owner_ids) && t.owner_ids.length > 0
      ? (meta?.users || []).filter((u) => t.owner_ids.includes(u.id))
      : t.owner
      ? [t.owner]
      : [];
  const ownersLabel = ownersList.length
    ? ownersList.map((u) => formatUserName(u, meta?.users)).join(', ')
    : t.owner_id
    ? formatUserName(t.owner_id, meta?.users)
    : 'brak';

  const coordsList =
    t.coordinators && t.coordinators.length > 0
      ? t.coordinators
      : Array.isArray(t.coordinator_ids) && t.coordinator_ids.length > 0
      ? (meta?.users || []).filter((u) => t.coordinator_ids.includes(u.id))
      : t.coordinator
      ? [t.coordinator]
      : [];
  const coordinatorsLabel = coordsList.length
    ? coordsList.map((u) => formatUserName(u, meta?.users)).join(', ')
    : t.coordinator_id
    ? formatUserName(t.coordinator_id, meta?.users)
    : 'brak';

  return { ownersLabel, coordinatorsLabel };
};

export const computeTicketWorkflow = (safeTicket, { setModal, setTab }) => {
  if (!safeTicket) {
    return { steps: [], doneCount: 0, checklistDoneCount: 0, nextStep: null };
  }
  const t = safeTicket;
  const { devices, events, attachments, drafts } = t;
  const flags = t.flags || t.aux_flags || [];

  const hasOwnerAndContract = Boolean(t.owner_id && (t.contract_id || t.warranty_basis !== 'nieustalone'));
  const hasConfirmOrSentPlk = Boolean(
    t.confirmed_at ||
      drafts.some((d) => ['sent', 'wysłany'].includes(d.status) && (d.recipient_type === 'plk' || d.audience === 'plk')) ||
      events.some((e) => e.kind === 'email_out' || e.kind === 'letter_sent')
  );
  const hasNoDispute = !flags.includes('Spór co do odpowiedzialności');
  const hasDiagnosisAndLiability = Boolean(
    t.liability &&
      t.liability !== 'Nieustalona' &&
      t.liability !== 'Przyczyna nieustalona / sporna' &&
      hasNoDispute
  );
  const hasRealizationDone = Boolean(
    t.resolution_type &&
      t.repair_date &&
      ['Do weryfikacji', 'Do zamknięcia', 'Zamknięte'].includes(t.status)
  );
  const hasEvidenceAttachment = attachments.some(
    (a) => !a.is_archived && ['protokol', 'pomiar', 'zdjecie', 'potwierdzenie'].includes(a.category || a.kind)
  );
  const hasNoDocWait = !flags.includes('Oczekiwanie na dokumenty');
  const hasVerificationAndProtocol = Boolean(
    t.verification_result &&
      hasEvidenceAttachment &&
      hasNoDocWait &&
      ['Do zamknięcia', 'Zamknięte'].includes(t.status)
  );
  const hasFinalClientComm = Boolean(
    t.client_response_summary ||
      drafts.some(
        (d) =>
          ['approved', 'zatwierdzony', 'sent', 'wysłany'].includes(d.status) &&
          (d.template_key === 'plk_done' ||
            /usuni[eę]ci[ea]\s+wady|zako[nń]czeni|zamkni[eę]ci/i.test(d.subject || '') ||
            /usuni[eę]ci[ea]\s+wady|potwierdzenie\s+zako[nń]czenia/i.test(d.body || d.content || ''))
      ) ||
      events.some(
        (e) =>
          ['email_out', 'letter_sent'].includes(e.kind) &&
          /usuni[eę]ci[ea]\s+wady|zako[nń]czeni|zamkni[eę]ci/i.test(`${e.title || ''} ${e.details || ''}`)
      )
  );
  const isClosed = t.status === 'Zamknięte';

  const closeChecklistItems = [
    Boolean(t.resolution_type),
    Boolean(t.repair_date),
    Boolean(t.verification_result),
    hasEvidenceAttachment,
    hasFinalClientComm,
    hasNoDispute,
    hasNoDocWait
  ];
  const checklistDoneCount = closeChecklistItems.filter(Boolean).length;

  const hasProductOrBypass = devices.length > 0 || flags.includes(PRODUCT_OUTSIDE_ETA_FLAG);
  const steps = [
    {
      num: 1,
      shortTitle: 'Rejestracja',
      title: '1. Rejestracja',
      desc: 'Wpływ zgłoszenia, lokalizacja, załączniki',
      done: true,
      actionLabel: 'Edytuj dane',
      onAction: () => setModal('edit')
    },
    {
      num: 2,
      shortTitle: 'Kwalifikacja',
      title: '2. Kwalifikacja',
      desc: flags.includes(PRODUCT_OUTSIDE_ETA_FLAG) && !devices.length
        ? 'Właściciel, umowa · produkt spoza bazy ETA (do uzupełnienia)'
        : 'Właściciel, umowa, produkt ETA (lub spoza bazy)',
      done: hasOwnerAndContract && hasProductOrBypass,
      actionLabel: !t.owner_id ? 'Przypisz właściciela' : !hasProductOrBypass ? 'Podłącz produkt / spoza bazy' : 'Edytuj kwalifikację',
      onAction: () => setModal(!t.owner_id ? 'assign' : !hasProductOrBypass ? 'link_product' : 'edit')
    },
    {
      num: 3,
      shortTitle: 'Potwierdzenie',
      title: '3. Potwierdzenie',
      desc: 'Potwierdzenie przyjęcia do PKP PLK',
      done: hasConfirmOrSentPlk,
      actionLabel: 'Pisma / Potwierdź',
      onAction: () => setTab && setTab('drafts')
    },
    {
      num: 4,
      shortTitle: 'Diagnostyka',
      title: '4. Diagnostyka',
      desc: t.vendor?.name ? `Odpowiedzialność (${t.vendor.name})` : 'Odpowiedzialność i wybór dostawcy',
      done: hasDiagnosisAndLiability,
      actionLabel: 'Odpowiedzialność / Dostawca',
      onAction: () => setModal('liability')
    },
    {
      num: 5,
      shortTitle: 'Realizacja',
      title: '5. Realizacja',
      desc:
        t.resolution_type && t.repair_date
          ? `${t.resolution_type} (${fmtD(t.repair_date)})`
          : 'Rodzaj rozwiązania + Data naprawy + Do zamknięcia',
      done: hasRealizationDone,
      actionLabel: hasRealizationDone ? 'Edytuj realizację' : 'Wpisz realizację',
      onAction: () => setModal('realization')
    },
    {
      num: 6,
      shortTitle: 'Weryfikacja',
      title: '6. Weryfikacja',
      desc:
        hasEvidenceAttachment && t.verification_result
          ? 'Wynik weryfikacji + Protokół PDF załączony'
          : 'Wynik weryfikacji + Kreator Protokołu PDF',
      done: hasVerificationAndProtocol,
      actionLabel: 'Weryfikacja i Protokół PDF',
      onAction: () => setModal('verification')
    },
    {
      num: 7,
      shortTitle: 'Zamknięcie',
      title: '7. Zamknięcie',
      desc: `Lista kontrolna zamknięcia: ${checklistDoneCount}/7 spełnionych`,
      done: isClosed,
      actionLabel: `Zamknij (${checklistDoneCount}/7)`,
      onAction: () => setModal('close')
    }
  ];

  const doneCount = steps.filter((s) => s.done).length;
  const nextStep = steps.find((s) => !s.done) || steps[steps.length - 1];

  return { steps, doneCount, checklistDoneCount, nextStep };
};
