const rosterUrl = "https://jsonplaceholder.typicode.com/users?_limit=10";
const clockUrl = "https://worldtimeapi.org/api/timezone/Asia/Kolkata";
const emailServiceUrl = "https://jsonplaceholder.typicode.com/posts";

// ========================================
// DOM SELECTORS - initialized in init()
// ========================================
let providerSelect, dateInput, loadSlotsBtn, refreshBtn, slotsGrid, slotsHeadline, slotMeta, bookingsList, clearBookingsBtn, statProviders, statBookings, statClock, lastSync;
let confirmModal, confirmTitle, confirmMeta, confirmBtn, notesInput;

// ========================================
// APP STATE
// ========================================
const mockSpecialists = [
  { id: 1, name: "Dr. Rajesh Kumar", specialty: "Senior Advisor", city: "Mumbai", email: "rajesh@subham.com", phone: "9876543210" },
  { id: 2, name: "Priya Sharma", specialty: "Expert Consultant", city: "Delhi", email: "priya@subham.com", phone: "9876543211" },
  { id: 3, name: "Amit Patel", specialty: "Lead Specialist", city: "Bangalore", email: "amit@subham.com", phone: "9876543212" },
  { id: 4, name: "Neha Verma", specialty: "Coordinator", city: "Pune", email: "neha@subham.com", phone: "9876543213" },
  { id: 5, name: "Vikram Singh", specialty: "Manager", city: "Hyderabad", email: "vikram@subham.com", phone: "9876543214" },
];

const state = {
  providers: mockSpecialists,
  nowUtc: null,
  target: null,
  bookings: [],
  pendingSlot: null,
  lastSyncTime: null,
};

// ========================================
// UTILITIES
// ========================================
function readBookings() {
  const stored = localStorage.getItem("subham-bookings");
  state.bookings = stored ? JSON.parse(stored) : [];
}

function saveBookings() {
  localStorage.setItem("subham-bookings", JSON.stringify(state.bookings));
  if (statBookings) statBookings.textContent = state.bookings.length;
}

async function fetchProviders() {
  try {
    console.log("📡 Fetching REAL specialists from JSONPlaceholder API...");
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);
    
    const res = await fetch(rosterUrl, { signal: controller.signal });
    clearTimeout(timeoutId);
    
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    const apiSpecialists = data.slice(0, 5).map((person) => ({
      id: person.id,
      name: person.name,
      specialty: person.company?.bs || "Consultant",
      city: person.address?.city || "Online",
      email: person.email,
      phone: person.phone,
    }));

    state.providers = apiSpecialists;
    console.log(`✅ SUCCESS: Loaded ${apiSpecialists.length} REAL specialists from API:`);
    apiSpecialists.forEach(p => console.log(`   - ${p.name} (${p.specialty}, ${p.city})`));
    
    statProviders.textContent = state.providers.length;
    renderProviderSelect();
  } catch (err) {
    console.warn("⚠️ API failed (", err.message, "), using MOCK data as fallback");
    state.providers = mockSpecialists;
    if (statProviders) statProviders.textContent = state.providers.length;
    renderProviderSelect();
  }
}

function renderProviderSelect() {
  if (!providerSelect) return;
  providerSelect.disabled = false;
  providerSelect.innerHTML = `<option value="">Choose a specialist...</option>`;
  state.providers.forEach((p) => {
    const opt = document.createElement("option");
    opt.value = p.id;
    opt.textContent = `${p.name} — ${p.specialty} (${p.city})`;
    providerSelect.appendChild(opt);
  });
  if (statProviders) statProviders.textContent = state.providers.length;
}

async function syncClock() {
  try {
    console.log("🕐 Syncing clock...");
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);
    
    const res = await fetch(clockUrl, { signal: controller.signal });
    clearTimeout(timeoutId);
    
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.nowUtc = new Date(data.datetime);
    state.lastSyncTime = new Date();

    const timeStr = state.nowUtc.toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    if (statClock) statClock.textContent = timeStr;
    
    const syncStr = new Date().toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
    });
    if (lastSync) lastSync.textContent = `✓ Synced at ${syncStr}`;
    console.log(`✅ Synced (${timeStr})`);
  } catch (err) {
    console.warn("⚠️ Using local time:", err.message);
    state.nowUtc = new Date();
    const timeStr = state.nowUtc.toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    if (statClock) statClock.textContent = timeStr;
    if (lastSync) lastSync.textContent = `⟲ Local: ${timeStr}`;
  }
}

function setMinDate() {
  if (!dateInput) return;
  const today = new Date().toISOString().split("T")[0];
  dateInput.min = today;
  dateInput.value = today;
}

function buildSlots(date) {
  const slots = [];
  for (let hour = 9; hour <= 17; hour++) {
    ["00", "30"].forEach((minute) => {
      const label = `${String(hour).padStart(2, "0")}:${minute}`;
      slots.push(label);
    });
  }
  return slots.map((label) => ({
    label,
    disabled: isSlotDisabled(date, label),
  }));
}

function isSlotDisabled(date, slotLabel) {
  const targetDate = new Date(`${date}T${slotLabel}:00+05:30`);
  const now = state.nowUtc || new Date();
  if (targetDate < now) return true;
  
  const alreadyBooked = state.bookings.some(
    (item) =>
      item.date === date &&
      item.slot === slotLabel &&
      item.providerId === state.target?.providerId,
  );
  return alreadyBooked;
}

function renderSlots(providerId, date) {
  if (!slotsGrid) return;
  const provider = state.providers.find((p) => p.id === Number(providerId));

  if (!provider || !date) {
    slotsGrid.innerHTML = `<div class="col-12 text-center text-secondary">Select specialist + date</div>`;
    return;
  }

  state.target = { providerId: provider.id, providerName: provider.name, date };
  if (slotsHeadline) slotsHeadline.textContent = `Slots for ${provider.name}`;
  if (slotMeta) slotMeta.textContent = `${new Date(date).toDateString()} • ${new Date().toLocaleTimeString("en-IN")}`;

  const slots = buildSlots(date);
  slotsGrid.innerHTML = "";

  slots.forEach((slot) => {
    const col = document.createElement("div");
    col.className = "col-6 col-xl-4";

    const card = document.createElement("div");
    card.className = `slot-card h-100 ${slot.disabled ? "disabled" : ""}`;
    card.innerHTML = `
      <div class="fw-semibold">${slot.label}</div>
      <div class="small text-secondary">${slot.disabled ? "Unavailable" : "Tap to book"}</div>
    `;

    if (!slot.disabled) {
      card.onclick = () => openModal(provider, date, slot.label);
    }

    col.appendChild(card);
    slotsGrid.appendChild(col);
  });
}

function openModal(provider, date, slotLabel) {
  state.pendingSlot = { provider, date, slotLabel };
  if (confirmTitle) confirmTitle.textContent = provider.name;
  if (confirmMeta) confirmMeta.textContent = `${date} · ${slotLabel} IST`;
  if (notesInput) notesInput.value = "";
  if (confirmModal) confirmModal.show();
}

function renderBookings() {
  if (!bookingsList) return;
  bookingsList.innerHTML = "";

  if (!state.bookings.length) {
    bookingsList.innerHTML = `<div class="text-secondary small">No bookings yet.</div>`;
    return;
  }

  state.bookings
    .slice()
    .sort((a, b) => `${a.date}${a.slot}`.localeCompare(`${b.date}${b.slot}`))
    .forEach((booking) => {
      const card = document.createElement("div");
      card.className = "booking-card";

      card.innerHTML = `
        <div class="d-flex justify-content-between align-items-start gap-3">
          <div>
            <div class="fw-semibold">${booking.provider}</div>
            <div class="small text-secondary">${booking.date} · ${booking.slot}</div>
            <div class="small text-muted">${booking.notes || "No notes"}</div>
          </div>
          <button class="btn btn-sm btn-outline-danger" data-id="${booking.id}">
            <i class="bi bi-x"></i>
          </button>
        </div>
      `;

      card.querySelector("button").onclick = () => cancelBooking(booking.id);
      bookingsList.appendChild(card);
    });
}

function cancelBooking(id) {
  state.bookings = state.bookings.filter((booking) => booking.id !== id);
  saveBookings();
  renderBookings();
  if (state.target) {
    renderSlots(state.target.providerId, state.target.date);
  }
}

async function sendConfirmationEmail(booking) {
  try {
    console.log("📧 Sending email...");
    const payload = {
      userId: booking.providerId,
      title: `Appointment Confirmed - ${booking.provider}`,
      body: `Appointment with ${booking.provider}\nDate: ${booking.date}\nTime: ${booking.slot} IST`,
    };

    const res = await fetch(emailServiceUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (res.ok) console.log("✅ Email queued");
  } catch (err) {
    console.warn("⚠️ Email failed, booking saved locally");
  }
}

// ========================================
// INITIALIZATION
// ========================================
async function init() {
  // Initialize DOM selectors
  providerSelect = document.getElementById("providerSelect");
  dateInput = document.getElementById("dateInput");
  loadSlotsBtn = document.getElementById("loadSlotsBtn");
  refreshBtn = document.getElementById("refreshBtn");
  slotsGrid = document.getElementById("slotsGrid");
  slotsHeadline = document.getElementById("slotsHeadline");
  slotMeta = document.getElementById("slotMeta");
  bookingsList = document.getElementById("bookingsList");
  clearBookingsBtn = document.getElementById("clearBookingsBtn");
  statProviders = document.getElementById("statProviders");
  statBookings = document.getElementById("statBookings");
  statClock = document.getElementById("statClock");
  lastSync = document.getElementById("lastSync");

  // Modal elements
  confirmModal = new bootstrap.Modal(document.getElementById("confirmModal"));
  confirmTitle = document.getElementById("confirmTitle");
  confirmMeta = document.getElementById("confirmMeta");
  confirmBtn = document.getElementById("confirmBtn");
  notesInput = document.getElementById("notesInput");

  console.log("🚀 Initializing Subham Scheduler...");
  
  // Load and display specialists immediately from pre-loaded mock data
  renderProviderSelect();
  
  // Load persistent bookings
  readBookings();
  setMinDate();

  // Show initial time
  state.nowUtc = new Date();
  const initialTime = state.nowUtc.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  if (statClock) statClock.textContent = initialTime;
  if (lastSync) lastSync.textContent = "⏳ Syncing...";

  // Fetch fresh data from APIs in parallel
  console.log("⏳ Updating from APIs...");
  try {
    await Promise.all([fetchProviders(), syncClock()]);
    console.log("✅ Data updated!");
  } catch (err) {
    console.warn("⚠️ Some APIs offline, using local data");
  }

  // Render bookings UI
  renderBookings();

  // ========================================
  // EVENT LISTENERS
  // ========================================
  if (confirmBtn) {
    confirmBtn.addEventListener("click", () => {
      if (!state.pendingSlot) return;

      const payload = {
        id: crypto.randomUUID(),
        providerId: state.pendingSlot.provider.id,
        provider: state.pendingSlot.provider.name,
        specialty: state.pendingSlot.provider.specialty,
        date: state.pendingSlot.date,
        slot: state.pendingSlot.slotLabel,
        notes: notesInput.value.trim(),
      };

      state.bookings.push(payload);
      saveBookings();
      renderSlots(state.pendingSlot.provider.id, state.pendingSlot.date);
      renderBookings();
      sendConfirmationEmail(payload);
      confirmModal.hide();
    });
  }

  if (clearBookingsBtn) {
    clearBookingsBtn.addEventListener("click", () => {
      if (!state.bookings.length) return;
      if (confirm("Clear all bookings?")) {
        state.bookings = [];
        saveBookings();
        readBookings();
        if (state.target) renderSlots(state.target.providerId, state.target.date);
      }
    });
  }

  if (loadSlotsBtn) {
    loadSlotsBtn.addEventListener("click", async () => {
      const providerId = providerSelect.value;
      const date = dateInput.value;
      if (!providerId || !date) {
        alert("Select both specialist and date");
        return;
      }
      await syncClock();
      renderSlots(providerId, date);
    });
  }

  if (refreshBtn) {
    refreshBtn.addEventListener("click", async () => {
      console.log("🔄 Refreshing...");
      await syncClock();
      if (state.target) renderSlots(state.target.providerId, state.target.date);
    });
  }

  console.log("✅ Subham Scheduler ready!");
}

// Start app when DOM is ready
document.addEventListener("DOMContentLoaded", init);
