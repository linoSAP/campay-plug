import {
  ApiError,
  AuthError,
  CamPayClient,
  ConfigError,
  NetworkError,
  RateLimitError,
  ValidationError,
} from "../dist/index.js";

const ENVIRONMENTS = {
  DEV: {
    label: "Sandbox DEV",
    apiBaseUrl: "https://demo.campay.net/api",
    tokenUrl: "https://demo.campay.net/api/token/",
    maxAmount: 25,
    helper:
      "Mode DEV: utilisez les numeros de test CamPay. Le montant est limite a 25 XAF.",
  },
  PROD: {
    label: "Production",
    apiBaseUrl: "https://www.campay.net/api",
    tokenUrl: "https://www.campay.net/api/token/",
    maxAmount: null,
    helper:
      "Mode PROD: utilisez vos acces live et de vrais numeros clients.",
  },
};

const POLL_INTERVAL_MS = 3000;
const MAX_POLL_ATTEMPTS = 10;

const elements = {
  authForm: document.querySelector("#auth-form"),
  transactionForm: document.querySelector("#transaction-form"),
  stepOperationCard: document.querySelector("#step-operation-card"),
  authPill: document.querySelector("#auth-pill"),
  transactionPill: document.querySelector("#transaction-pill"),
  livePill: document.querySelector("#live-pill"),
  authMessage: document.querySelector("#auth-message"),
  modeChip: document.querySelector("#mode-chip"),
  environmentCard: document.querySelector("#environment-card"),
  resultBanner: document.querySelector("#result-banner"),
  jsonOutput: document.querySelector("#json-output"),
  authSubmit: document.querySelector("#auth-submit"),
  transactionSubmit: document.querySelector("#transaction-submit"),
  togglePassword: document.querySelector("#toggle-password"),
  passwordInput: document.querySelector("#password"),
  usernameInput: document.querySelector("#username"),
  resetAuth: document.querySelector("#reset-auth"),
  prefillDemo: document.querySelector("#prefill-demo"),
  copyJson: document.querySelector("#copy-json"),
  operatorInput: document.querySelector("#operator"),
  firstNameInput: document.querySelector("#first-name"),
  lastNameInput: document.querySelector("#last-name"),
  phoneInput: document.querySelector("#phone"),
  amountInput: document.querySelector("#amount"),
  descriptionInput: document.querySelector("#description"),
  serviceReferenceInput: document.querySelector("#service-reference"),
  emailInput: document.querySelector("#email"),
  serviceNotesInput: document.querySelector("#service-notes"),
  factReference: document.querySelector("#fact-reference"),
  factUssd: document.querySelector("#fact-ussd"),
  factOperator: document.querySelector("#fact-operator"),
  factStatus: document.querySelector("#fact-status"),
  timeline: {
    auth: document.querySelector('[data-step="auth"]'),
    collect: document.querySelector('[data-step="collect"]'),
    status: document.querySelector('[data-step="status"]'),
    payload: document.querySelector('[data-step="payload"]'),
  },
  environmentRadios: Array.from(
    document.querySelectorAll('input[name="environment"]'),
  ),
  presetButtons: Array.from(document.querySelectorAll(".preset-btn")),
};

const state = {
  auth: {
    environment: "DEV",
    username: "",
    password: "",
    verified: false,
    validatedAt: null,
  },
  client: null,
  currentRunId: 0,
};

initialize();

function initialize() {
  syncEnvironmentUI("DEV");
  prefillDemoValues("237677777777", "MTN");
  resetTimeline();

  elements.authForm.addEventListener("submit", handleAuthSubmit);
  elements.transactionForm.addEventListener("submit", handleTransactionSubmit);
  elements.resetAuth.addEventListener("click", resetAuthentication);
  elements.togglePassword.addEventListener("click", togglePasswordVisibility);
  elements.prefillDemo.addEventListener("click", () => prefillDemoValues());
  elements.copyJson.addEventListener("click", copyJsonPayload);

  for (const radio of elements.environmentRadios) {
    radio.addEventListener("change", () => {
      syncEnvironmentUI(radio.value);
      invalidateAuthIfChanged();
    });
  }

  for (const input of [elements.usernameInput, elements.passwordInput]) {
    input.addEventListener("input", invalidateAuthIfChanged);
  }

  for (const button of elements.presetButtons) {
    button.addEventListener("click", () => {
      const phone = button.dataset.phone ?? "";
      const operator = button.dataset.operator ?? "MTN";
      prefillDemoValues(phone, operator);
    });
  }
}

async function handleAuthSubmit(event) {
  event.preventDefault();

  const environment = getSelectedEnvironment();
  const username = elements.usernameInput.value.trim();
  const password = elements.passwordInput.value.trim();

  if (!username || !password) {
    setAuthState("error", "Les champs username et password sont requis.");
    return;
  }

  setButtonLoading(elements.authSubmit, true, "Verification...");
  setAuthState(
    "pending",
    `Verification des acces ${ENVIRONMENTS[environment].label} en cours...`,
  );

  try {
    const authResult = await verifyCredentials({ environment, username, password });

    state.auth = {
      environment,
      username,
      password,
      verified: true,
      validatedAt: new Date().toISOString(),
    };
    state.client = createGatewayClient({
      environment,
      username,
      password,
      initialToken: authResult?.token ?? null,
    });

    setAuthState(
      "success",
      `Acces valides en ${environment}. Vous pouvez maintenant lancer une collecte.`,
    );
    unlockOperationStep();
    markTimeline("auth", "complete");
  } catch (error) {
    state.client = null;
    state.auth.verified = false;
    lockOperationStep();
    setAuthState("error", formatError(error));
    markTimeline("auth", "idle");
  } finally {
    setButtonLoading(elements.authSubmit, false, "Tester les acces");
  }
}

async function handleTransactionSubmit(event) {
  event.preventDefault();

  if (!state.auth.verified || !state.client) {
    setAuthState("error", "Validez les acces CamPay avant de passer a l'operation.");
    lockOperationStep();
    return;
  }

  const formData = collectFormData();
  const validationError = validateOperationForm(formData, state.auth.environment);

  if (validationError) {
    renderTransactionError(validationError);
    return;
  }

  const description = buildDescription(formData);
  const collectPayload = {
    amount: formData.amount,
    currency: "XAF",
    from: formData.phone,
    description,
    external_reference: formData.serviceReference,
  };

  const runId = Date.now();
  state.currentRunId = runId;

  resetResultZone();
  setButtonLoading(elements.transactionSubmit, true, "Transaction en cours...");
  setTransactionState("pending", "Initialisation de la transaction...");
  markTimeline("collect", "active");
  markTimeline("status", "idle");
  markTimeline("payload", "idle");

  try {
    const collectResponse = await state.client.initCollect(collectPayload);

    if (state.currentRunId !== runId) {
      return;
    }

    updateFacts({
      reference: collectResponse.reference,
      ussd: collectResponse.ussd_code,
      operator: uppercaseOperator(collectResponse.operator),
      status: "PENDING",
    });

    setTransactionState(
      "pending",
      `Collect initie. Le client doit confirmer sur son telephone. Reference ${collectResponse.reference}.`,
    );
    markTimeline("collect", "complete");
    markTimeline("status", "active");

    const finalStatus = await pollTransactionStatus(
      runId,
      collectResponse.reference,
      collectResponse,
      formData,
    );

    if (!finalStatus || state.currentRunId !== runId) {
      return;
    }

    if (finalStatus.status === "SUCCESSFUL") {
      const servicePayload = buildServicePayload({
        auth: state.auth,
        collectResponse,
        statusResponse: finalStatus,
        formData,
      });

      renderSuccess(finalStatus, servicePayload);
      markTimeline("status", "complete");
      markTimeline("payload", "complete");
    } else if (finalStatus.status === "FAILED") {
      renderFailed(finalStatus);
      markTimeline("status", "complete");
      markTimeline("payload", "idle");
    } else {
      renderPendingTimeout(finalStatus);
      markTimeline("status", "active");
    }
  } catch (error) {
    renderTransactionError(formatError(error));
    markTimeline("collect", "idle");
    markTimeline("status", "idle");
    markTimeline("payload", "idle");
  } finally {
    setButtonLoading(elements.transactionSubmit, false, "Lancer la transaction");
  }
}

async function pollTransactionStatus(runId, reference, collectResponse, formData) {
  let latestStatus = {
    reference,
    status: "PENDING",
    amount: Number(formData.amount),
    currency: "XAF",
    operator: uppercaseOperator(collectResponse.operator),
  };

  for (let attempt = 1; attempt <= MAX_POLL_ATTEMPTS; attempt += 1) {
    await sleep(POLL_INTERVAL_MS);

    if (state.currentRunId !== runId) {
      return null;
    }

    const statusResponse = await state.client.getStatus(reference);
    latestStatus = statusResponse;

    updateFacts({
      reference,
      ussd: collectResponse.ussd_code,
      operator: statusResponse.operator,
      status: statusResponse.status,
    });

    setTransactionState(
      statusResponse.status === "PENDING" ? "pending" : statusBadgeTone(statusResponse.status),
      statusResponse.status === "PENDING"
        ? `Tentative ${attempt}/${MAX_POLL_ATTEMPTS}: transaction encore en attente de confirmation.`
        : `Statut ${statusResponse.status} recu depuis CamPay.`,
    );

    if (statusResponse.status !== "PENDING") {
      return statusResponse;
    }
  }

  return latestStatus;
}

function collectFormData() {
  return {
    operator: elements.operatorInput.value,
    firstName: elements.firstNameInput.value.trim(),
    lastName: elements.lastNameInput.value.trim(),
    phone: normalizePhone(elements.phoneInput.value),
    amount: elements.amountInput.value.trim(),
    description: elements.descriptionInput.value.trim(),
    serviceReference: elements.serviceReferenceInput.value.trim(),
    email: elements.emailInput.value.trim(),
    serviceNotes: elements.serviceNotesInput.value.trim(),
  };
}

function validateOperationForm(formData, environment) {
  if (!formData.firstName || !formData.lastName) {
    return "Le nom et le prenom sont requis.";
  }

  if (!validatePhone(formData.phone)) {
    return "Le numero doit respecter le format 2376XXXXXXXX.";
  }

  if (!validatePositiveInteger(formData.amount)) {
    return "Le montant doit etre un entier strictement positif.";
  }

  const amount = Number(formData.amount);

  if (environment === "DEV" && amount > ENVIRONMENTS.DEV.maxAmount) {
    return "En mode DEV, CamPay limite cette simulation a 25 XAF.";
  }

  if (!formData.description) {
    return "Le motif de paiement est requis.";
  }

  if (!formData.serviceReference) {
    return "La reference service est requise.";
  }

  if (formData.serviceReference.length > 100) {
    return "La reference service ne doit pas depasser 100 caracteres.";
  }

  return null;
}

async function verifyCredentials({ environment, username, password }) {
  const response = await fetch(ENVIRONMENTS[environment].tokenUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ username, password }),
  });

  if (!response.ok) {
    const errorData = await safeJson(response);
    const message =
      errorData?.message ||
      errorData?.detail ||
      errorData?.error ||
      `Authentication failed: ${response.status} ${response.statusText}`;

    if (response.status === 401 || response.status === 403) {
      throw new AuthError(message, response.status);
    }

    if (response.status === 429) {
      throw new RateLimitError(message, getRetryAfterSeconds(response));
    }

    throw new ApiError(message, response.status, errorData);
  }

  return response.json();
}

function createGatewayClient({ environment, username, password, initialToken }) {
  if (environment === "DEV") {
    return new CamPayClient({ username, password, environment });
  }

  return createDirectGatewayClient({
    environment,
    username,
    password,
    initialToken,
  });
}

function createDirectGatewayClient({
  environment,
  username,
  password,
  initialToken = null,
}) {
  let token = initialToken;

  async function ensureToken() {
    if (token) {
      return token;
    }

    const authResponse = await verifyCredentials({
      environment,
      username,
      password,
    });
    token = authResponse.token;
    return token;
  }

  async function withTokenRetry(operation) {
    const activeToken = await ensureToken();

    try {
      return await operation(activeToken);
    } catch (error) {
      if (!(error instanceof AuthError)) {
        throw error;
      }

      token = null;
      const refreshedToken = await ensureToken();
      return operation(refreshedToken);
    }
  }

  return {
    async initCollect(payload) {
      return withTokenRetry((activeToken) =>
        requestJson({
          url: `${ENVIRONMENTS[environment].apiBaseUrl}/collect/`,
          method: "POST",
          token: activeToken,
          body: payload,
          fallbackMessage: "Collect failed",
        }),
      );
    },
    async getStatus(reference) {
      return withTokenRetry((activeToken) =>
        requestJson({
          url: `${ENVIRONMENTS[environment].apiBaseUrl}/transaction/${reference}/`,
          method: "GET",
          token: activeToken,
          fallbackMessage: "Status check failed",
          notFoundMessage: `Transaction ${reference} not found`,
          notFoundCode: "TRANSACTION_NOT_FOUND",
        }),
      );
    },
  };
}

async function requestJson({
  url,
  method,
  token,
  body,
  fallbackMessage,
  notFoundMessage,
  notFoundCode,
}) {
  try {
    const response = await fetch(url, {
      method,
      headers: {
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Token ${token}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });

    if (!response.ok) {
      const errorData = await safeJson(response);
      const message =
        errorData?.message ||
        errorData?.detail ||
        errorData?.error ||
        `${fallbackMessage}: ${response.status} ${response.statusText}`;

      if (response.status === 401 || response.status === 403) {
        throw new AuthError(message, response.status);
      }

      if (response.status === 429) {
        throw new RateLimitError(message, getRetryAfterSeconds(response));
      }

      if (response.status === 404 && notFoundMessage) {
        throw new ApiError(notFoundMessage, 404, errorData, notFoundCode);
      }

      throw new ApiError(message, response.status, errorData);
    }

    return response.json();
  } catch (error) {
    if (
      error instanceof AuthError ||
      error instanceof ApiError ||
      error instanceof RateLimitError
    ) {
      throw error;
    }

    if (error instanceof Error) {
      throw new NetworkError(error.message);
    }

    throw new NetworkError("Unknown network error");
  }
}

function unlockOperationStep() {
  elements.stepOperationCard.classList.remove("locked");
  setPill(elements.authPill, "success", "Valide");
  setPill(elements.transactionPill, "neutral", "Pret");
}

function lockOperationStep() {
  elements.stepOperationCard.classList.add("locked");
  setPill(elements.authPill, "error", "Bloque");
  setPill(elements.transactionPill, "neutral", "En attente");
}

function resetAuthentication() {
  state.auth = {
    environment: "DEV",
    username: "",
    password: "",
    verified: false,
    validatedAt: null,
  };
  state.client = null;
  state.currentRunId += 1;

  elements.authForm.reset();
  elements.environmentRadios[0].checked = true;
  syncEnvironmentUI("DEV");
  prefillDemoValues("237677777777", "MTN");
  resetResultZone();
  resetTimeline();
  lockOperationStep();
  setAuthState(
    "neutral",
    "Selectionnez l'environnement puis saisissez vos credentials CamPay.",
  );
}

function invalidateAuthIfChanged() {
  const environment = getSelectedEnvironment();
  const username = elements.usernameInput.value.trim();
  const password = elements.passwordInput.value.trim();
  const authChanged =
    state.auth.environment !== environment ||
    state.auth.username !== username ||
    state.auth.password !== password;

  if (!authChanged || !state.auth.verified) {
    return;
  }

  state.auth.verified = false;
  state.client = null;
  lockOperationStep();
  setAuthState(
    "neutral",
    "Les acces ont change. Relancez le test d'authentification pour continuer.",
  );
  markTimeline("auth", "idle");
}

function syncEnvironmentUI(environment) {
  elements.modeChip.textContent = environment;
  elements.environmentCard.querySelector(".mini-title").textContent =
    environment === "DEV" ? "Sandbox presets" : "Production live";
  elements.environmentCard.querySelector(".mini-hint").innerHTML =
    environment === "DEV"
      ? 'Disponibles uniquement en <code>DEV</code> pour accelerer les tests de bout en bout.'
      : "En production, utilisez de vrais numeros et des acces live CamPay.";

  const disabled = environment !== "DEV";
  for (const button of elements.presetButtons) {
    button.disabled = disabled;
  }

  if (environment === "DEV" && (!elements.amountInput.value || Number(elements.amountInput.value) > 25)) {
    elements.amountInput.value = "25";
  }

  if (environment === "PROD" && isSandboxNumber(normalizePhone(elements.phoneInput.value))) {
    elements.phoneInput.value = "";
  }

  setAuthState("neutral", ENVIRONMENTS[environment].helper);
}

function setAuthState(tone, message) {
  elements.authMessage.textContent = message;
  setPill(
    elements.authPill,
    tone,
    tone === "success"
      ? "Valide"
      : tone === "pending"
        ? "Test..."
        : tone === "error"
          ? "Erreur"
          : "A verifier",
  );
}

function setTransactionState(tone, message) {
  elements.resultBanner.textContent = message;
  elements.resultBanner.className = `result-banner ${tone}`;
  setPill(
    elements.transactionPill,
    tone === "neutral" ? "neutral" : tone,
    tone === "success"
      ? "Succes"
      : tone === "pending"
        ? "En cours"
        : tone === "error"
          ? "Echec"
          : "Pret",
  );
  setPill(
    elements.livePill,
    tone === "neutral" ? "neutral" : tone,
    tone === "success"
      ? "Live OK"
      : tone === "pending"
        ? "Polling"
        : tone === "error"
          ? "Stop"
          : "Idle",
  );
}

function renderSuccess(statusResponse, servicePayload) {
  setTransactionState(
    "success",
    "Paiement confirme. Le payload JSON ci-contre est pret a etre consomme par votre service.",
  );
  updateFacts({
    reference: statusResponse.reference,
    ussd: elements.factUssd.textContent,
    operator: statusResponse.operator,
    status: statusResponse.status,
  });
  elements.jsonOutput.textContent = JSON.stringify(servicePayload, null, 2);
}

function renderFailed(statusResponse) {
  setTransactionState(
    "error",
    "La transaction a ete refusee ou a echoue. Aucun payload service n'a ete emis.",
  );
  updateFacts({
    reference: statusResponse.reference,
    ussd: elements.factUssd.textContent,
    operator: statusResponse.operator,
    status: statusResponse.status,
  });
  elements.jsonOutput.textContent = JSON.stringify(
    {
      message: "La transaction a echoue.",
      reference: statusResponse.reference,
      status: statusResponse.status,
      operator: statusResponse.operator,
    },
    null,
    2,
  );
}

function renderPendingTimeout(statusResponse) {
  setTransactionState(
    "pending",
    "La transaction reste en attente apres plusieurs verifications. Continuez le polling cote service si necessaire.",
  );
  updateFacts({
    reference: statusResponse.reference,
    ussd: elements.factUssd.textContent,
    operator: statusResponse.operator,
    status: statusResponse.status,
  });
  elements.jsonOutput.textContent = JSON.stringify(
    {
      message: "Transaction encore en attente.",
      reference: statusResponse.reference,
      status: statusResponse.status,
      nextAction: "Relancer getStatus plus tard cote service.",
    },
    null,
    2,
  );
}

function renderTransactionError(message) {
  setTransactionState("error", message);
  elements.jsonOutput.textContent = JSON.stringify(
    {
      message,
    },
    null,
    2,
  );
  setPill(elements.transactionPill, "error", "Erreur");
  setPill(elements.livePill, "error", "Stop");
}

function buildServicePayload({ auth, collectResponse, statusResponse, formData }) {
  return {
    event: "campay.collect.confirmed",
    environment: auth.environment,
    authenticated_at: auth.validatedAt,
    payment: {
      reference: statusResponse.reference,
      external_reference: formData.serviceReference,
      status: statusResponse.status,
      amount: statusResponse.amount,
      currency: statusResponse.currency,
      ussd_code: collectResponse.ussd_code,
      operator: statusResponse.operator,
      operator_reference: statusResponse.operator_reference ?? null,
    },
    customer: {
      first_name: formData.firstName,
      last_name: formData.lastName,
      phone: formData.phone,
      email: formData.email || null,
      requested_operator: formData.operator,
    },
    service: {
      reason: formData.description,
      reference: formData.serviceReference,
      notes: formData.serviceNotes || null,
    },
    metadata: {
      generated_at: new Date().toISOString(),
      integration_source: "implementation-example/simulation.html",
    },
  };
}

function buildDescription(formData) {
  return `${formData.description} | ${formData.firstName} ${formData.lastName}`;
}

function updateFacts({ reference, ussd, operator, status }) {
  elements.factReference.textContent = reference ?? "-";
  elements.factUssd.textContent = ussd ?? "-";
  elements.factOperator.textContent = operator ?? "-";
  elements.factStatus.textContent = status ?? "-";
}

function resetResultZone() {
  setTransactionState("neutral", "La transaction n'a pas encore demarre.");
  updateFacts({
    reference: "-",
    ussd: "-",
    operator: "-",
    status: "-",
  });
  elements.jsonOutput.textContent = JSON.stringify(
    {
      message: "Le payload apparaitra ici apres une transaction reussie.",
    },
    null,
    2,
  );
}

function resetTimeline() {
  for (const item of Object.values(elements.timeline)) {
    item.classList.remove("active", "complete");
  }
}

function markTimeline(step, mode) {
  const item = elements.timeline[step];

  if (!item) {
    return;
  }

  item.classList.remove("active", "complete");

  if (mode === "active") {
    item.classList.add("active");
  }

  if (mode === "complete") {
    item.classList.add("complete");
  }
}

function prefillDemoValues(phone = "237677777777", operator = "MTN") {
  elements.operatorInput.value = operator;
  elements.firstNameInput.value = "Nella";
  elements.lastNameInput.value = "Ndzi";
  elements.phoneInput.value = phone;
  elements.amountInput.value = getSelectedEnvironment() === "DEV" ? "25" : "1500";
  elements.descriptionInput.value = "Paiement abonnement premium";
  elements.serviceReferenceInput.value = generateServiceReference();
  elements.emailInput.value = "nella.ndzi@example.com";
  elements.serviceNotesInput.value =
    "Payload destine a un service de gestion des abonnements ou commandes.";
}

function generateServiceReference() {
  return `SVC-${Date.now()}`;
}

function togglePasswordVisibility() {
  const visible = elements.passwordInput.type === "text";
  elements.passwordInput.type = visible ? "password" : "text";
  elements.togglePassword.textContent = visible ? "Voir" : "Masquer";
}

async function copyJsonPayload() {
  try {
    await navigator.clipboard.writeText(elements.jsonOutput.textContent);
    elements.copyJson.textContent = "Copie";
    window.setTimeout(() => {
      elements.copyJson.textContent = "Copier";
    }, 1200);
  } catch {
    elements.copyJson.textContent = "Impossible";
    window.setTimeout(() => {
      elements.copyJson.textContent = "Copier";
    }, 1200);
  }
}

function setButtonLoading(button, loading, label) {
  button.disabled = loading;
  button.textContent = label;
  button.classList.toggle("is-loading", loading);
}

function setPill(element, tone, label) {
  element.className = `status-pill ${tone}`;
  element.textContent = label;
}

function getSelectedEnvironment() {
  const checked = elements.environmentRadios.find((radio) => radio.checked);
  return checked ? checked.value : "DEV";
}

function validatePhone(phone) {
  return /^2376[0-9]{8}$/.test(phone);
}

function normalizePhone(phone) {
  return phone.replace(/\s+/g, "");
}

function validatePositiveInteger(value) {
  const numeric = Number(value);
  return Number.isInteger(numeric) && numeric > 0;
}

function formatError(error) {
  if (typeof error === "string") {
    return error;
  }

  if (error instanceof ValidationError) {
    return error.field ? `${error.message} Champ: ${error.field}.` : error.message;
  }

  if (error instanceof AuthError) {
    return `Authentification CamPay echouee. ${error.message}`;
  }

  if (error instanceof RateLimitError) {
    return error.retryAfterSeconds
      ? `CamPay limite temporairement les requetes. Reessayez dans ${error.retryAfterSeconds}s.`
      : "CamPay limite temporairement les requetes. Reessayez dans quelques instants.";
  }

  if (error instanceof ApiError) {
    return `Erreur API CamPay: ${error.message}`;
  }

  if (error instanceof NetworkError) {
    return `Erreur reseau: ${error.message}`;
  }

  if (error instanceof ConfigError) {
    return `Erreur de configuration: ${error.message}`;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Une erreur inconnue est survenue.";
}

function statusBadgeTone(status) {
  return status === "SUCCESSFUL" ? "success" : status === "FAILED" ? "error" : "pending";
}

function uppercaseOperator(operator) {
  return String(operator || "").toUpperCase() || "-";
}

function isSandboxNumber(phone) {
  return [
    "237677777777",
    "237677777770",
    "237699999999",
    "237699999990",
  ].includes(phone);
}

async function safeJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function getRetryAfterSeconds(response) {
  const header = response.headers.get("retry-after");
  const parsed = Number(header);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

function sleep(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}
