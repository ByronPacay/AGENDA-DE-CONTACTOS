// Claves de almacenamiento para mantener datos y tema entre recargas
const STORAGE_KEY_CONTACTS = "agenda_contactos_v1";
const STORAGE_KEY_THEME = "agenda_tema_v1";
const MAX_ALLOWED_DATE = "2026-02-26";
const MIN_ALLOWED_DATE = "1900-01-01";
const MIN_ALLOWED_YEAR = 1900;
const MAX_ALLOWED_YEAR = 2026;
const [MAX_DATE_YEAR, MAX_DATE_MONTH, MAX_DATE_DAY] = MAX_ALLOWED_DATE
  .split("-")
  .map(Number);
const [MIN_DATE_YEAR, MIN_DATE_MONTH, MIN_DATE_DAY] = MIN_ALLOWED_DATE
  .split("-")
  .map(Number);

// Referencias principales del DOM
const contactForm = document.getElementById("contactForm");
const submitBtn = document.getElementById("submitBtn");
const cancelEditBtn = document.getElementById("cancelEditBtn");
const contactTableBody = document.getElementById("contactTableBody");
const contactCounter = document.getElementById("contactCounter");
const themeToggle = document.getElementById("themeToggle");
const themeToggleText = document.getElementById("themeToggleText");
const formFeedback = document.getElementById("formFeedback");
const birthdateInput = document.getElementById("fechaNacimiento");
const birthDaySelect = document.getElementById("nacimientoDia");
const birthMonthSelect = document.getElementById("nacimientoMes");
const birthYearSelect = document.getElementById("nacimientoAnio");

// Estado de la aplicacion
let contacts = [];
let editingContactId = null;

// Campos del formulario (12 campos solicitados)
const formFieldIds = [
  "nombres",
  "apellidos",
  "telefono",
  "correo",
  "empresa",
  "cargo",
  "direccion",
  "ciudad",
  "pais",
  "fechaNacimiento",
  "categoria",
  "notas"
];

const allowedCategories = ["Familia", "Trabajo", "Amistad", "Proveedor", "Otro"];

// Inicializacion principal
document.addEventListener("DOMContentLoaded", () => {
  setupDateConstraints();
  loadTheme();
  loadContacts();
  renderContacts();

  contactForm.addEventListener("submit", handleFormSubmit);
  cancelEditBtn.addEventListener("click", resetFormState);
  themeToggle.addEventListener("click", toggleTheme);

  // Delegacion de eventos para editar/eliminar desde la tabla
  contactTableBody.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;

    const id = button.dataset.id;
    const action = button.dataset.action;

    if (action === "edit") {
      startEditingContact(id);
    } else if (action === "delete") {
      deleteContact(id);
    }
  });
});

function setupDateConstraints() {
  // Se usa fecha desplegable (dia/mes/anio) y se sincroniza al campo oculto
  buildBirthdateSelectors();
  bindBirthdateEvents();
  syncBirthdateHiddenField();
}

function loadContacts() {
  const raw = localStorage.getItem(STORAGE_KEY_CONTACTS);
  if (!raw) {
    contacts = [];
    return;
  }

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      contacts = [];
      return;
    }

    // Se sanitiza la data para evitar errores por registros antiguos o dañados
    contacts = parsed
      .map((item) => sanitizeContact(item))
      .filter((item) => item !== null);

    // Elimina duplicados heredados por telefono/correo para mantener consistencia
    contacts = dedupeContacts(contacts);
    sortContacts();

    saveContacts();
  } catch (error) {
    console.error("No se pudo leer el listado de contactos:", error);
    contacts = [];
  }
}

function saveContacts() {
  localStorage.setItem(STORAGE_KEY_CONTACTS, JSON.stringify(contacts));
}

function handleFormSubmit(event) {
  event.preventDefault();
  setFeedback("");
  syncBirthdateHiddenField();

  const rawData = readFormData();
  const normalizedData = normalizeContactData(rawData);
  const validationError = validateContactData(normalizedData);

  if (validationError) {
    setFeedback(validationError, "error");
    showSwalMessage("error", "Formulario invalido", validationError);
    return;
  }

  const duplicateError = validateUniqueContact(normalizedData, editingContactId);
  if (duplicateError) {
    setFeedback(duplicateError, "error");
    showSwalMessage("error", "Contacto duplicado", duplicateError);
    return;
  }

  if (editingContactId) {
    // Modo edicion: reemplazar los datos del contacto existente
    contacts = contacts.map((contact) =>
      contact.id === editingContactId ? { ...contact, ...normalizedData } : contact
    );
    setFeedback("Contacto actualizado correctamente.", "success");
    showSwalToast("success", "Contacto actualizado");
  } else {
    // Modo registro: crear un nuevo contacto
    contacts.push({
      id: buildContactId(),
      ...normalizedData
    });
    setFeedback("Contacto registrado correctamente.", "success");
    showSwalToast("success", "Contacto registrado");
  }

  sortContacts();
  saveContacts();
  renderContacts();
  resetFormState({ keepFeedback: true });
}

function readFormData() {
  const data = {};

  // Se recorren dinamicamente los 12 campos para no duplicar logica
  for (const fieldId of formFieldIds) {
    const field = document.getElementById(fieldId);
    data[fieldId] = typeof field.value === "string" ? field.value.trim() : "";
  }

  return data;
}

function normalizeContactData(contactData) {
  return {
    nombres: normalizeText(contactData.nombres),
    apellidos: normalizeText(contactData.apellidos),
    telefono: normalizePhone(contactData.telefono),
    correo: normalizeEmail(contactData.correo),
    empresa: normalizeText(contactData.empresa),
    cargo: normalizeText(contactData.cargo),
    direccion: normalizeText(contactData.direccion),
    ciudad: normalizeText(contactData.ciudad),
    pais: normalizeText(contactData.pais),
    fechaNacimiento: (contactData.fechaNacimiento || "").trim(),
    categoria: (contactData.categoria || "").trim(),
    notas: normalizeNotes(contactData.notas)
  };
}

function sanitizeContact(contact) {
  if (!contact || typeof contact !== "object") return null;

  const id = typeof contact.id === "string" && contact.id ? contact.id : buildContactId();
  const normalized = normalizeContactData(contact);
  const validationError = validateContactData(normalized);

  if (validationError) return null;

  return { id, ...normalized };
}

function validateContactData(data) {
  if (!isValidText(data.nombres, 2, 60)) return "Ingresa nombres validos (2 a 60 caracteres).";
  if (!isValidText(data.apellidos, 2, 60)) return "Ingresa apellidos validos (2 a 60 caracteres).";

  if (!/^\+?\d{7,15}$/.test(data.telefono)) {
    return "Telefono invalido. Usa solo numeros y opcional + al inicio (7 a 15 digitos).";
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.correo) || data.correo.length > 120) {
    return "Correo electronico invalido.";
  }

  if (!isValidText(data.empresa, 2, 80)) return "Empresa invalida (2 a 80 caracteres).";
  if (!isValidText(data.cargo, 2, 80)) return "Cargo invalido (2 a 80 caracteres).";
  if (!isValidText(data.direccion, 4, 150)) return "Direccion invalida (4 a 150 caracteres).";
  if (!isValidText(data.ciudad, 2, 80)) return "Ciudad invalida (2 a 80 caracteres).";
  if (!isValidText(data.pais, 2, 80)) return "Pais invalido (2 a 80 caracteres).";

  if (!isValidBirthdate(data.fechaNacimiento)) {
    return "Fecha de nacimiento invalida. Debe estar entre 01/01/1900 y 26/02/2026.";
  }

  if (!allowedCategories.includes(data.categoria)) {
    return "Selecciona una categoria valida.";
  }

  if (data.notas.length > 250) {
    return "Las notas no pueden superar los 250 caracteres.";
  }

  return "";
}

function validateUniqueContact(data, currentId) {
  const samePhone = contacts.find(
    (contact) => contact.telefono === data.telefono && contact.id !== currentId
  );
  if (samePhone) {
    return "Ya existe un contacto con ese telefono.";
  }

  const sameEmail = contacts.find(
    (contact) => contact.correo === data.correo && contact.id !== currentId
  );
  if (sameEmail) {
    return "Ya existe un contacto con ese correo electronico.";
  }

  return "";
}

function startEditingContact(id) {
  const contact = contacts.find((item) => item.id === id);
  if (!contact) {
    setFeedback("No se encontro el contacto seleccionado.", "error");
    showSwalMessage("error", "Error", "No se encontro el contacto seleccionado.");
    return;
  }

  editingContactId = id;

  // Cargar datos del contacto seleccionado en el formulario
  for (const fieldId of formFieldIds) {
    const field = document.getElementById(fieldId);
    field.value = contact[fieldId] ?? "";
  }
  setBirthdateSelectorsFromValue(contact.fechaNacimiento);

  submitBtn.textContent = "Actualizar contacto";
  cancelEditBtn.hidden = false;
  setFeedback("Editando contacto. Realiza los cambios y guarda.", "success");
  showSwalToast("info", "Modo edicion activado");
  contactForm.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function deleteContact(id) {
  const contact = contacts.find((item) => item.id === id);
  if (!contact) {
    setFeedback("No se encontro el contacto a eliminar.", "error");
    showSwalMessage("error", "Error", "No se encontro el contacto a eliminar.");
    return;
  }

  const fullName = `${contact.nombres} ${contact.apellidos}`.trim();
  const shouldDelete = await showDeleteConfirm(fullName);

  if (!shouldDelete) return;

  contacts = contacts.filter((item) => item.id !== id);
  saveContacts();
  renderContacts();

  // Si se elimina el contacto que estaba en edicion, se limpia el formulario
  if (editingContactId === id) {
    resetFormState({ keepFeedback: true });
  }

  setFeedback("Contacto eliminado correctamente.", "success");
  showSwalToast("success", "Contacto eliminado");
}

function resetFormState(options = {}) {
  const { keepFeedback = false } = options;

  contactForm.reset();
  resetBirthdateSelectors();
  syncBirthdateHiddenField();
  editingContactId = null;
  submitBtn.textContent = "Registrar contacto";
  cancelEditBtn.hidden = true;

  if (!keepFeedback) {
    setFeedback("");
  }
}

function renderContacts() {
  contactTableBody.innerHTML = "";

  if (contacts.length === 0) {
    const emptyRow = document.createElement("tr");
    const emptyCell = document.createElement("td");
    emptyCell.colSpan = 7;
    emptyCell.className = "empty-state";
    emptyCell.textContent = "Aun no hay contactos registrados.";
    emptyRow.appendChild(emptyCell);
    contactTableBody.appendChild(emptyRow);
    updateCounter();
    return;
  }

  const fragment = document.createDocumentFragment();

  for (const contact of contacts) {
    const row = document.createElement("tr");

    // Columna 1: nombre + notas
    const nameCell = document.createElement("td");
    const nameStrong = document.createElement("strong");
    nameStrong.textContent = `${contact.nombres} ${contact.apellidos}`;
    nameCell.appendChild(nameStrong);

    if (contact.notas) {
      const notes = document.createElement("div");
      notes.textContent = contact.notas;
      notes.style.color = "var(--text-soft)";
      notes.style.marginTop = "0.3rem";
      notes.style.fontSize = "0.78rem";
      nameCell.appendChild(notes);
    }

    // Columna 2: telefono
    const phoneCell = document.createElement("td");
    phoneCell.textContent = contact.telefono;

    // Columna 3: correo
    const mailCell = document.createElement("td");
    mailCell.textContent = contact.correo;

    // Columna 4: empresa / cargo
    const jobCell = document.createElement("td");
    jobCell.textContent = `${contact.empresa} / ${contact.cargo}`;

    // Columna 5: ubicacion
    const locationCell = document.createElement("td");
    locationCell.textContent = `${contact.direccion}, ${contact.ciudad}, ${contact.pais}`;

    // Columna 6: categoria
    const categoryCell = document.createElement("td");
    const birthday = formatDate(contact.fechaNacimiento);
    categoryCell.textContent = `${contact.categoria} | Nac.: ${birthday}`;

    // Columna 7: acciones
    const actionsCell = document.createElement("td");
    const actionsWrapper = document.createElement("div");
    actionsWrapper.className = "action-buttons";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn-action";
    editBtn.dataset.action = "edit";
    editBtn.dataset.id = contact.id;
    editBtn.textContent = "Modificar";

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn-action btn-action--danger";
    deleteBtn.dataset.action = "delete";
    deleteBtn.dataset.id = contact.id;
    deleteBtn.textContent = "Eliminar";

    actionsWrapper.append(editBtn, deleteBtn);
    actionsCell.appendChild(actionsWrapper);

    row.append(
      nameCell,
      phoneCell,
      mailCell,
      jobCell,
      locationCell,
      categoryCell,
      actionsCell
    );

    fragment.appendChild(row);
  }

  contactTableBody.appendChild(fragment);
  updateCounter();
}

function updateCounter() {
  const count = contacts.length;
  contactCounter.textContent = `${count} ${count === 1 ? "contacto" : "contactos"}`;
}

function sortContacts() {
  contacts.sort((a, b) => {
    const fullNameA = `${a.nombres} ${a.apellidos}`.toLowerCase();
    const fullNameB = `${b.nombres} ${b.apellidos}`.toLowerCase();
    return fullNameA.localeCompare(fullNameB, "es");
  });
}

function toggleTheme() {
  const currentTheme = document.body.dataset.theme === "dark" ? "dark" : "light";
  const nextTheme = currentTheme === "dark" ? "light" : "dark";

  applyTheme(nextTheme);
  localStorage.setItem(STORAGE_KEY_THEME, nextTheme);
}

function loadTheme() {
  const storedTheme = localStorage.getItem(STORAGE_KEY_THEME);
  const theme = storedTheme === "dark" ? "dark" : "light";
  applyTheme(theme);
}

function applyTheme(theme) {
  if (theme === "dark") {
    document.body.dataset.theme = "dark";
  } else {
    document.body.removeAttribute("data-theme");
  }

  // El texto del boton indica que modo se activara al hacer clic
  themeToggleText.textContent = theme === "dark" ? "Modo claro" : "Modo oscuro";
}

function setFeedback(message, type = "") {
  formFeedback.textContent = message;
  formFeedback.classList.remove("form-feedback--error", "form-feedback--success");

  if (type === "error") {
    formFeedback.classList.add("form-feedback--error");
  } else if (type === "success") {
    formFeedback.classList.add("form-feedback--success");
  }
}

function showSwalMessage(icon, title, text) {
  // Si SweetAlert2 no esta disponible, se usa un fallback nativo
  if (!window.Swal) {
    window.alert(`${title}: ${text}`);
    return;
  }

  window.Swal.fire({
    icon,
    title,
    text,
    confirmButtonText: "Entendido",
    confirmButtonColor: "#0e7a6b"
  });
}

function showSwalToast(icon, title) {
  if (!window.Swal) return;

  window.Swal.fire({
    toast: true,
    position: "top-end",
    icon,
    title,
    showConfirmButton: false,
    timer: 1800,
    timerProgressBar: true
  });
}

async function showDeleteConfirm(fullName) {
  if (!window.Swal) {
    return window.confirm(`¿Deseas eliminar a "${fullName}" de la agenda?`);
  }

  const result = await window.Swal.fire({
    title: "¿Eliminar contacto?",
    text: `Se eliminara a "${fullName}" del listado.`,
    icon: "warning",
    showCancelButton: true,
    confirmButtonText: "Si, eliminar",
    cancelButtonText: "Cancelar",
    confirmButtonColor: "#c84545",
    cancelButtonColor: "#6b7280"
  });

  return result.isConfirmed;
}

function formatDate(rawDate) {
  if (!rawDate) return "-";
  const date = new Date(`${rawDate}T00:00:00`);

  if (Number.isNaN(date.getTime())) return rawDate;

  return date.toLocaleDateString("es-ES", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });
}

function isValidBirthdate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  if (value < MIN_ALLOWED_DATE) return false;
  if (value > MAX_ALLOWED_DATE) return false;

  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return false;

  return true;
}

function isValidText(value, min, max) {
  if (typeof value !== "string") return false;
  if (value.length < min || value.length > max) return false;

  // Valida letras, numeros, espacios y signos comunes de nombres/direcciones
  return /^[A-Za-z\u00C0-\u024F0-9\s.,#&:'\-_/()]+$/u.test(value);
}

function normalizeText(value) {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim();
}

function normalizePhone(value) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  return hasPlus ? `+${digits}` : digits;
}

function normalizeEmail(value) {
  if (typeof value !== "string") return "";
  return value.trim().toLowerCase();
}

function normalizeNotes(value) {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim();
}

function buildContactId() {
  // Se usa un ID unico confiable con fallback para navegadores antiguos
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return `${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function dedupeContacts(list) {
  const seenPhones = new Set();
  const seenEmails = new Set();
  const unique = [];

  for (const contact of list) {
    if (seenPhones.has(contact.telefono) || seenEmails.has(contact.correo)) {
      continue;
    }
    seenPhones.add(contact.telefono);
    seenEmails.add(contact.correo);
    unique.push(contact);
  }

  return unique;
}

function buildBirthdateSelectors() {
  fillYearOptions();
  refreshMonthOptions();
  refreshDayOptions();
}

function bindBirthdateEvents() {
  birthMonthSelect.addEventListener("change", () => {
    refreshDayOptions();
    syncBirthdateHiddenField();
  });

  birthYearSelect.addEventListener("change", () => {
    refreshMonthOptions();
    refreshDayOptions();
    syncBirthdateHiddenField();
  });

  birthDaySelect.addEventListener("change", syncBirthdateHiddenField);
}

function fillMonthOptions(monthStart = 1, monthEnd = 12) {
  const months = [
    { value: "01", label: "Enero" },
    { value: "02", label: "Febrero" },
    { value: "03", label: "Marzo" },
    { value: "04", label: "Abril" },
    { value: "05", label: "Mayo" },
    { value: "06", label: "Junio" },
    { value: "07", label: "Julio" },
    { value: "08", label: "Agosto" },
    { value: "09", label: "Septiembre" },
    { value: "10", label: "Octubre" },
    { value: "11", label: "Noviembre" },
    { value: "12", label: "Diciembre" }
  ];

  birthMonthSelect.innerHTML = '<option value="">Mes</option>';
  for (const month of months) {
    const monthNumber = Number(month.value);
    if (monthNumber < monthStart || monthNumber > monthEnd) continue;

    const option = document.createElement("option");
    option.value = month.value;
    option.textContent = month.label;
    birthMonthSelect.appendChild(option);
  }
}

function fillYearOptions() {
  birthYearSelect.innerHTML = '<option value="">Anio</option>';

  for (let year = MAX_ALLOWED_YEAR; year >= MIN_ALLOWED_YEAR; year -= 1) {
    const option = document.createElement("option");
    option.value = String(year);
    option.textContent = String(year);
    birthYearSelect.appendChild(option);
  }
}

function refreshMonthOptions() {
  const selectedYear = Number(birthYearSelect.value);
  const previousMonth = birthMonthSelect.value;
  let monthStart = 1;
  let monthEnd = 12;

  if (selectedYear === MAX_DATE_YEAR) {
    monthEnd = MAX_DATE_MONTH;
  }

  if (selectedYear === MIN_DATE_YEAR) {
    monthStart = MIN_DATE_MONTH;
  }

  fillMonthOptions(monthStart, monthEnd);

  if (previousMonth) {
    const prevMonthNum = Number(previousMonth);
    if (prevMonthNum >= monthStart && prevMonthNum <= monthEnd) {
      birthMonthSelect.value = previousMonth;
    }
  }
}

function refreshDayOptions() {
  const selectedMonth = Number(birthMonthSelect.value);
  const selectedYear = Number(birthYearSelect.value);
  const previousDay = birthDaySelect.value;

  birthDaySelect.innerHTML = '<option value="">Dia</option>';

  if (!selectedMonth || !selectedYear) {
    birthDaySelect.disabled = true;
    return;
  }

  birthDaySelect.disabled = false;
  const daysInMonth = getDaysInMonth(selectedYear, selectedMonth);
  let dayStart = 1;
  let dayEnd = daysInMonth;

  if (selectedYear === MAX_DATE_YEAR && selectedMonth === MAX_DATE_MONTH) {
    dayEnd = Math.min(dayEnd, MAX_DATE_DAY);
  }

  if (selectedYear === MIN_DATE_YEAR && selectedMonth === MIN_DATE_MONTH) {
    dayStart = Math.max(dayStart, MIN_DATE_DAY);
  }

  for (let day = dayStart; day <= dayEnd; day += 1) {
    const option = document.createElement("option");
    option.value = String(day).padStart(2, "0");
    option.textContent = String(day).padStart(2, "0");
    birthDaySelect.appendChild(option);
  }

  if (previousDay && Number(previousDay) >= dayStart && Number(previousDay) <= dayEnd) {
    birthDaySelect.value = previousDay.padStart(2, "0");
  }
}

function syncBirthdateHiddenField() {
  const day = birthDaySelect.value;
  const month = birthMonthSelect.value;
  const year = birthYearSelect.value;

  if (!day || !month || !year) {
    birthdateInput.value = "";
    return;
  }

  birthdateInput.value = `${year}-${month}-${day}`;
}

function setBirthdateSelectorsFromValue(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    resetBirthdateSelectors();
    return;
  }

  const [year, month, day] = isoDate.split("-");
  birthYearSelect.value = year;
  birthMonthSelect.value = month;
  refreshDayOptions();
  birthDaySelect.value = day;
  syncBirthdateHiddenField();
}

function resetBirthdateSelectors() {
  birthYearSelect.value = "";
  birthMonthSelect.value = "";
  refreshDayOptions();
  birthDaySelect.value = "";
  syncBirthdateHiddenField();
}

function getDaysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}
