// =============================================
// TOMA ZÉ - Versão Ultra Simplificada
// =============================================

const MEDS = [
    {
        id: "puran",
        name: "PURAN T4",
        time: "06:00",
        period: "Em Jejum",
        dosage: "1 Comprimido",
        image: "assets/puran.jpg",
        phrase: "Ô Zé, acorda! Hora do Puran em jejum! Toma logo senão a filha chega!",
        needsPressure: false
    },
    {
        id: "losartana_manha",
        name: "LOSARTANA",
        time: "10:00",
        period: "Manhã",
        dosage: "1 Comprimido",
        image: "assets/losartana.jpg",
        phrase: "Zé! Toma a Losartana da manhã! A patroa tá vigiando, hein!",
        needsPressure: false
    },
    {
        id: "glifage",
        name: "GLIFAGE",
        time: "12:00",
        period: "Almoço",
        dosage: "2 Comprimidos",
        image: "assets/glifage.jpg",
        phrase: "Hora do Glifage, Zé! São dois comprimidos! Dois, viu? Toma logo!",
        needsPressure: false
    },
    {
        id: "noite",
        name: "ROSUVASTATINA + RIVASTIGMINA",
        time: "20:05",
        period: "Noite",
        dosage: "1 de cada",
        image: "assets/noite.jpg",
        phrase: "Zé! Hora dos remédios da noite! Toma direitinho pra filha não brigar!",
        needsPressure: false
    },
    {
        id: "ultimos",
        name: "METROPOLOL + LOSARTANA",
        time: "22:00",
        period: "Antes de Dormir",
        dosage: "1 de cada",
        image: "assets/ultimos.jpg",
        phrase: "Mede a pressão, Zé! Depois toma os últimos do dia! A filha tá vigiando!",
        needsPressure: true
    }
];

// --- Estado ---
let state = {
    taken: {},        // { medId: true }
    pressure: false,  // pressão medida hoje
    notified: {},     // { medId: true } para alertas de atraso
    weekly: { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null },
    logs: []
};

let simulating = false;
let simOffset = 0;
let alarmActive = false;
let alarmMed = null;
let alarmIsTest = false;
let alarmRepeatTimer = null;
let lastMinute = -1;

// --- Inicialização ---
document.addEventListener("DOMContentLoaded", () => {
    loadState();
    startClock();
    setupSimulator();
    setupDaughterPanel();
    setupAlarmButtons();
    updateHomeScreen();

    // Ativa o áudio no primeiro toque
    document.body.addEventListener("click", () => {
        try { beep(true); } catch(e) {}
    }, { once: true });
});

// --- Persistência ---
function saveState() {
    localStorage.setItem("tz3", JSON.stringify(state));
}

function loadState() {
    const s = localStorage.getItem("tz3");
    if (s) {
        const parsed = JSON.parse(s);
        state = { ...state, ...parsed };
    }
    if (!state.logs.length) {
        state.logs = [{ t: "Sistema", m: "Monitoramento ativo.", u: false }];
    }
}

// --- Relógio ---
function now() {
    return simulating ? new Date(Date.now() + simOffset) : new Date();
}

function timeStr(d) {
    return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
}

function startClock() {
    setInterval(() => {
        const n = now();
        document.getElementById("clock").innerText = timeStr(n);

        const opts = { weekday: 'long', day: 'numeric', month: 'long' };
        document.getElementById("date-text").innerText = n.toLocaleDateString('pt-BR', opts);

        const min = n.getHours() * 60 + n.getMinutes();
        if (min !== lastMinute) {
            lastMinute = min;
            checkAlarms(n);
            checkMissed(n);
            updateHomeScreen();
        }
    }, 1000);
}

// --- Tela Home Ultra Clean ---
function updateHomeScreen() {
    const n = now();
    const nowMin = n.getHours() * 60 + n.getMinutes();
    const msgEl = document.getElementById("ze-message");
    const hintEl = document.getElementById("ze-next-hint");

    // Acha o próximo remédio não tomado
    const pending = MEDS.filter(m => !state.taken[m.id]);

    if (pending.length === 0) {
        msgEl.innerHTML = '<span class="emoji">🏆</span>Parabéns, Zé!';
        hintEl.innerHTML = "Você tomou todos os remédios de hoje!<br>Pode descansar tranquilo. ❤️";
        return;
    }

    // Encontra o próximo pelo horário
    const sorted = [...pending].sort((a, b) => {
        const [ha, ma] = a.time.split(":").map(Number);
        const [hb, mb] = b.time.split(":").map(Number);
        return (ha * 60 + ma) - (hb * 60 + mb);
    });

    let next = sorted.find(m => {
        const [h, mi] = m.time.split(":").map(Number);
        return (h * 60 + mi) >= nowMin;
    }) || sorted[0];

    msgEl.innerHTML = '<span class="emoji">😊</span>Tudo certo, Zé!';
    hintEl.innerHTML = `Próximo remédio às <strong>${next.time}</strong>:<br><strong>${next.name}</strong> (${next.period})`;
}

// --- Alarmes ---
function checkAlarms(n) {
    const ts = timeStr(n);
    for (const med of MEDS) {
        if (med.time === ts && !state.taken[med.id] && !alarmActive) {
            openAlarm(med, false);
            break;
        }
    }

    // Reset diário à meia-noite
    if (n.getHours() === 0 && n.getMinutes() === 0) {
        resetDay(n);
    }
}

function checkMissed(n) {
    const nowMin = n.getHours() * 60 + n.getMinutes();
    for (const med of MEDS) {
        if (state.taken[med.id]) continue;
        const [h, m] = med.time.split(":").map(Number);
        if (nowMin > h * 60 + m + 30 && !state.notified[med.id]) {
            state.notified[med.id] = true;
            addLog(timeStr(n), `⚠️ ZÉ NÃO TOMOU ${med.name} das ${med.time}!`, true);
            saveState();
        }
    }
}

// --- Alarme Full-Screen ---
function openAlarm(med, isTest) {
    alarmActive = true;
    alarmMed = med;
    alarmIsTest = isTest;

    document.getElementById("alarm-photo").src = med.image;
    document.getElementById("alarm-name").innerText = med.name;
    document.getElementById("alarm-dosage").innerText = `💊 ${med.dosage}`;
    document.getElementById("alarm-phrase").innerText = `"${med.phrase}"`;

    const btnPressao = document.getElementById("alarm-btn-pressao");
    const btnTomei = document.getElementById("alarm-btn-tomei");
    const warnPressao = document.getElementById("alarm-pressure-warn");

    if (med.needsPressure) {
        btnPressao.style.display = "flex";
        if (state.pressure) {
            btnPressao.disabled = true;
            btnPressao.innerText = "✅ PRESSÃO MEDIDA";
            btnTomei.disabled = false;
            warnPressao.style.display = "none";
        } else {
            btnPressao.disabled = false;
            btnPressao.innerText = "🌡️ JÁ MEDI A PRESSÃO";
            btnTomei.disabled = true;
            warnPressao.style.display = "block";
        }
    } else {
        btnPressao.style.display = "none";
        btnTomei.disabled = false;
        warnPressao.style.display = "none";
    }

    document.getElementById("alarm-screen").classList.add("active");

    // Toca bip + voz
    playAlarmSound(med.phrase);
    if (alarmRepeatTimer) clearInterval(alarmRepeatTimer);
    alarmRepeatTimer = setInterval(() => {
        if (alarmActive) playAlarmSound(med.phrase);
    }, 12000);
}

function closeAlarm() {
    alarmActive = false;
    alarmMed = null;
    alarmIsTest = false;
    if (alarmRepeatTimer) clearInterval(alarmRepeatTimer);
    document.getElementById("alarm-screen").classList.remove("active");
    window.speechSynthesis.cancel();
    updateHomeScreen();
}

// --- Som: Bip + Voz Engraçada ---
function playAlarmSound(text) {
    beep(false);
    setTimeout(() => {
        if (alarmActive) speak(text);
    }, 1000);
}

function beep(silent) {
    try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        const ctx = new Ctx();
        const vol = silent ? 0 : 0.25;

        // Bip 1 (agudo)
        const o1 = ctx.createOscillator();
        const g1 = ctx.createGain();
        o1.type = 'sine';
        o1.frequency.value = 880;
        g1.gain.setValueAtTime(vol, ctx.currentTime);
        g1.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
        o1.connect(g1); g1.connect(ctx.destination);
        o1.start(); o1.stop(ctx.currentTime + 0.3);

        // Bip 2 (mais grave, logo depois)
        setTimeout(() => {
            const o2 = ctx.createOscillator();
            const g2 = ctx.createGain();
            o2.type = 'sine';
            o2.frequency.value = 660;
            g2.gain.setValueAtTime(vol, ctx.currentTime);
            g2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
            o2.connect(g2); g2.connect(ctx.destination);
            o2.start(); o2.stop(ctx.currentTime + 0.35);
        }, 250);
    } catch(e) {}
}

function speak(text) {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'pt-BR';
    u.pitch = 1.4;   // Tom mais agudo = mais engraçado e caricato
    u.rate = 1.05;    // Ligeiramente animado

    const voices = window.speechSynthesis.getVoices();
    const pt = voices.find(v => v.lang.includes('pt-BR'));
    if (pt) u.voice = pt;

    window.speechSynthesis.speak(u);
}

// --- Ações dos Botões do Alarme ---
function setupAlarmButtons() {
    document.getElementById("alarm-btn-tomei").addEventListener("click", () => {
        if (!alarmMed) return;
        if (alarmIsTest) {
            closeAlarm();
            addLog("Teste", `📢 Teste do ${alarmMed.name} concluído.`, false);
            return;
        }
        state.taken[alarmMed.id] = true;
        saveState();
        const n = now();
        addLog(timeStr(n), `✅ Zé tomou ${alarmMed.name}.`, false);

        speak("Muito bem, Zé! Tomou direitinho!");
        closeAlarm();
        checkDayComplete(n);
    });

    document.getElementById("alarm-btn-pressao").addEventListener("click", () => {
        if (!alarmMed) return;
        state.pressure = true;
        saveState();

        document.getElementById("alarm-btn-pressao").disabled = true;
        document.getElementById("alarm-btn-pressao").innerText = "✅ PRESSÃO MEDIDA";
        document.getElementById("alarm-btn-tomei").disabled = false;
        document.getElementById("alarm-pressure-warn").style.display = "none";

        speak("Pressão medida! Agora toma o remédio, Zé!");
        addLog(timeStr(now()), "🩺 Zé mediu a pressão.", false);
    });

    document.getElementById("btn-close-congrats").addEventListener("click", () => {
        document.getElementById("congrats-screen").classList.remove("active");
    });
}

// --- Dia Completo? ---
function checkDayComplete(n) {
    if (MEDS.every(m => state.taken[m.id])) {
        state.weekly[n.getDay()] = true;
        saveState();
        updateWeek();

        if (Object.values(state.weekly).every(v => v === true)) {
            openCongrats();
        }
    }
}

function resetDay(n) {
    const prev = (n.getDay() - 1 + 7) % 7;
    state.weekly[prev] = MEDS.every(m => state.taken[m.id]);
    state.taken = {};
    state.pressure = false;
    state.notified = {};
    if (state.logs.length > 30) state.logs = state.logs.slice(-15);
    addLog("00:00", "🔄 Novo dia. Remédios reiniciados.", false);
    saveState();
    updateHomeScreen();
}

// --- Painel da Filha ---
function setupDaughterPanel() {
    document.getElementById("btn-open-config").addEventListener("click", () => {
        document.getElementById("daughter-overlay").classList.add("active");
        renderTestList();
        renderLogs();
        updateWeek();
    });

    document.getElementById("btn-close-config").addEventListener("click", () => {
        document.getElementById("daughter-overlay").classList.remove("active");
    });

    document.getElementById("daughter-overlay").addEventListener("click", (e) => {
        if (e.target.id === "daughter-overlay") {
            document.getElementById("daughter-overlay").classList.remove("active");
        }
    });

    document.getElementById("btn-whatsapp").addEventListener("click", () => {
        const t = encodeURIComponent("Alarme do Toma Zé! Verifique se o Zé tomou os remédios.");
        window.open(`https://api.whatsapp.com/send?text=${t}`, '_blank');
    });

    // Duplo clique na semana = simula semana perfeita
    document.getElementById("week-row").addEventListener("dblclick", () => {
        for (let d = 0; d <= 6; d++) state.weekly[d] = true;
        saveState();
        updateWeek();
        document.getElementById("daughter-overlay").classList.remove("active");
        openCongrats();
    });
}

function renderTestList() {
    const list = document.getElementById("test-list");
    list.innerHTML = "";
    MEDS.forEach(med => {
        const row = document.createElement("div");
        row.className = "test-row";
        row.innerHTML = `
            <div>
                <div class="test-row-info">${med.name}</div>
                <div class="test-row-time">⏰ ${med.time} · ${med.period}</div>
            </div>
            <button class="btn-test" data-id="${med.id}">📢 Testar</button>
        `;
        row.querySelector(".btn-test").addEventListener("click", () => {
            document.getElementById("daughter-overlay").classList.remove("active");
            openAlarm(med, true);
        });
        list.appendChild(row);
    });
}

// --- Simulador ---
function setupSimulator() {
    const slider = document.getElementById("time-slider");
    const display = document.getElementById("sim-display");

    slider.addEventListener("input", () => {
        simulating = true;
        const mins = parseInt(slider.value);
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        display.innerText = `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;

        const real = new Date();
        const target = new Date(real);
        target.setHours(h, m, 0, 0);
        simOffset = target.getTime() - real.getTime();
        updateHomeScreen();
    });

    document.getElementById("btn-real-time").addEventListener("click", () => {
        simulating = false;
        simOffset = 0;
        const real = new Date();
        slider.value = real.getHours() * 60 + real.getMinutes();
        display.innerText = timeStr(real);
        updateHomeScreen();
    });
}

// --- Logs ---
function addLog(t, m, u) {
    state.logs.push({ t, m, u });
    saveState();
    renderLogs();
}

function renderLogs() {
    const box = document.getElementById("log-box");
    box.innerHTML = "";
    [...state.logs].reverse().forEach(log => {
        const line = document.createElement("div");
        line.className = log.u ? "alert-line" : "";
        line.innerHTML = `<strong>[${log.t}]</strong> ${log.m}`;
        box.appendChild(line);
    });
}

// --- Semana ---
function updateWeek() {
    const today = now().getDay();
    const letters = { 1: "S", 2: "T", 3: "Q", 4: "Q", 5: "S", 6: "S", 0: "D" };
    document.querySelectorAll(".week-dot").forEach(dot => {
        const d = parseInt(dot.getAttribute("data-day"));
        dot.className = "week-dot";
        dot.innerText = letters[d];

        if (state.weekly[d] === true) { dot.classList.add("ok"); dot.innerText = "✓"; }
        else if (state.weekly[d] === false) { dot.classList.add("fail"); dot.innerText = "✗"; }
        if (d === today) dot.classList.add("today");
    });
}

// --- Parabéns ---
function openCongrats() {
    document.getElementById("congrats-screen").classList.add("active");
    celebrate();
    confetti();
}

function celebrate() {
    try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        const ctx = new Ctx();
        const notes = [261.63, 329.63, 392, 523.25];
        let t = ctx.currentTime;
        notes.forEach(f => {
            const o = ctx.createOscillator();
            const g = ctx.createGain();
            o.type = 'triangle'; o.frequency.value = f;
            g.gain.setValueAtTime(0.1, t);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
            o.connect(g); g.connect(ctx.destination);
            o.start(t); o.stop(t + 0.25);
            t += 0.2;
        });
    } catch(e) {}
}

function confetti() {
    const colors = ["#f43f5e", "#10b981", "#3b82f6", "#fbbf24", "#a855f7"];
    for (let i = 0; i < 35; i++) {
        const c = document.createElement("div");
        c.className = "confetti";
        c.style.left = Math.random() * 100 + "vw";
        c.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
        c.style.animationDelay = Math.random() * 1.5 + "s";
        const sz = Math.random() * 6 + 6;
        c.style.width = sz + "px";
        c.style.height = sz + "px";
        document.body.appendChild(c);
        setTimeout(() => c.remove(), 4000);
    }
}
