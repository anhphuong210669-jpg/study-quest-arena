
import { QUESTIONS } from "./questions.js";
import { firebaseConfig, FIREBASE_READY } from "./firebase-config.js";

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getDatabase, ref, set, get, update, onValue,
  remove, runTransaction
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const $ = id => document.getElementById(id);

const screens = ["home", "lobby", "battle", "results"];

const skills = [
  { id: "double", name: "Nhân đôi điểm", desc: "Câu đúng tiếp theo nhận gấp đôi điểm.", icon: "✨" },
  { id: "time", name: "Thêm thời gian", desc: "Cộng thêm 8 giây cho câu hiện tại.", icon: "⏳" },
  { id: "fifty", name: "Gợi ý 50:50", desc: "Ẩn hai đáp án sai ở câu hiện tại.", icon: "🔍" },
  { id: "streak", name: "Chuỗi tập trung", desc: "Nếu trả lời đúng câu tiếp theo, nhận thêm 80 điểm.", icon: "🔥" },
  { id: "shield", name: "Khiên bảo toàn", desc: "Giữ nguyên điểm hiện có nếu trả lời sai một câu.", icon: "🛡️" },
  { id: "lucky", name: "Vận may", desc: "Cơ hội nhận thêm 30–100 điểm khi trả lời đúng.", icon: "🍀" }
];

let app, auth, db, uid, roomId;
let isHost = false;
let roomUnsub = null;
let playerUnsub = null;
let roomData = null;
let playersData = {};
let currentSkill = null;
let answerLocked = false;
let timerLoop = null;
let questionSet = [];
let myName = "Player";
let advancing = false;
let confettiPlayed = false;

const totalQuestions = 10;
const questionSeconds = 20;

// ==============================
// CÁC HÀM CƠ BẢN
// ==============================

function show(id) {
  screens.forEach(s => $(s).classList.toggle("active", s === id));
}

function message(id, text) {
  $(id).textContent = text;
}

function toast(text) {
  $("toast").textContent = text;
  $("toast").classList.add("show");
  setTimeout(() => $("toast").classList.remove("show"), 2200);
}

function shuffle(a) {
  return [...a].sort(() => Math.random() - 0.5);
}

function code() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

function scoreOf(p) {
  return Number(p?.score || 0);
}

function sortedPlayers() {
  return Object.entries(playersData).sort(
    (a, b) => scoreOf(b[1]) - scoreOf(a[1])
  );
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function renderPlayers() {
  const list = sortedPlayers();

  $("playerCount").textContent = `${list.length}/10`;

  $("players").innerHTML = list.map(([id, p]) => `
    <div class="player">
      <span class="avatar">${(p.name || "?").slice(0, 1).toUpperCase()}</span>
      <span>${escapeHtml(p.name || "Player")}${p.host ? " 👑" : ""}</span>
    </div>
  `).join("");
}

function renderRanks(target) {
  const list = sortedPlayers();

  $(target).innerHTML = list.map(([id, p], i) => `
    <div class="rank-row">
      <span class="rank-no">${["🥇", "🥈", "🥉"][i] || i + 1}</span>
      <span>${escapeHtml(p.name || "Player")}${id === uid ? " (Bạn)" : ""}</span>
      <strong>${scoreOf(p)} XP</strong>
    </div>
  `).join("");
}

// ==============================
// HIỆU ỨNG GAME
// ==============================

function showXPPop(points, element) {
  if (!points || !element) return;

  const rect = element.getBoundingClientRect();
  const pop = document.createElement("span");

  pop.className = "xp-pop";
  pop.textContent = `+${points} XP`;
  pop.style.left = `${rect.left + rect.width / 2}px`;
  pop.style.top = `${rect.top}px`;

  document.body.appendChild(pop);

  setTimeout(() => pop.remove(), 1300);
}

function launchConfetti() {
  const colors = [
    "#ffe477", "#65d9ff", "#ff7aa2",
    "#9d8cff", "#72f0ae"
  ];

  for (let i = 0; i < 70; i++) {
    const piece = document.createElement("span");

    piece.className = "confetti";
    piece.style.left = `${Math.random() * 100}vw`;
    piece.style.background = colors[i % colors.length];
    piece.style.animationDelay = `${Math.random() * 0.8}s`;

    document.body.appendChild(piece);

    setTimeout(() => piece.remove(), 3800);
  }
}

// ==============================
// KẾT NỐI FIREBASE
// ==============================

async function boot() {
  if (!FIREBASE_READY) {
    message("homeMsg", "Bạn cần kết nối Firebase trước khi chơi multiplayer.");
    return false;
  }

  try {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);

    const cred = await signInAnonymously(auth);

    uid = cred.user.uid;
    db = getDatabase(app);

    return true;
  } catch (e) {
    message("homeMsg", "Không kết nối được Firebase: " + e.message);
    return false;
  }
}

// ==============================
// TẠO PHÒNG
// ==============================

async function createRoom() {
  try {
    message("homeMsg", "Đang kết nối Firebase...");

    if (!await boot()) return;

    myName = $("nameInput").value.trim() || "Player";
    roomId = code();
    isHost = true;

    const q = shuffle(
      QUESTIONS.filter(q => q.correct !== null && q.correct !== undefined)
    ).slice(0, totalQuestions);

    if (q.length < totalQuestions) {
      message("homeMsg", "Cần ít nhất 10 câu hỏi có đáp án đúng.");
      return;
    }

    questionSet = q;

    const room = {
      code: roomId,
      host: uid,
      status: "lobby",
      createdAt: Date.now(),
      questionIds: q.map(q => q.id),
      questionIndex: 0,
      deadline: 0,
      players: {
        [uid]: {
          name: myName,
          score: 0,
          host: true,
          joinedAt: Date.now(),
          skill: null,
          skillUsed: false,
          answered: false
        }
      }
    };

    await set(ref(db, `rooms/${roomId}`), room);

    message("homeMsg", "");
    enterRoom();

  } catch (error) {
    console.error(error);
    message("homeMsg", "Không tạo được phòng: " + error.message);
  }
}

// ==============================
// THAM GIA PHÒNG
// ==============================

async function joinRoom() {
  try {
    if (!await boot()) return;

    myName = $("nameInput").value.trim() || "Player";
    roomId = $("codeInput").value.trim().toUpperCase();

    if (!roomId) {
      message("homeMsg", "Hãy nhập mã phòng.");
      return;
    }

    const snap = await get(ref(db, `rooms/${roomId}`));

    if (!snap.exists()) {
      message("homeMsg", "Không tìm thấy phòng.");
      return;
    }

    const room = snap.val();
    const count = Object.keys(room.players || {}).length;

    if (room.status !== "lobby") {
      message("homeMsg", "Trận đấu đã bắt đầu.");
      return;
    }

    if (count >= 10) {
      message("homeMsg", "Phòng đã đủ 10 người.");
      return;
    }

    await set(ref(db, `rooms/${roomId}/players/${uid}`), {
      name: myName,
      score: 0,
      host: false,
      joinedAt: Date.now(),
      skill: null,
      skillUsed: false,
      answered: false
    });

    isHost = false;
    enterRoom();

  } catch (error) {
    console.error(error);
    message("homeMsg", "Không tham gia được phòng: " + error.message);
  }
}

// ==============================
// VÀO PHÒNG
// ==============================

function enterRoom() {
  show("lobby");

  $("roomCode").textContent = roomId;
  $("startBtn").classList.toggle("hidden", !isHost);

  $("hostNote").textContent = isHost
    ? "Bạn là chủ phòng. Khi mọi người sẵn sàng, hãy bắt đầu."
    : "Đang chờ chủ phòng bắt đầu trận đấu.";

  if (roomUnsub) roomUnsub();
  if (playerUnsub) playerUnsub();

  roomUnsub = onValue(ref(db, `rooms/${roomId}`), snap => {
    if (!snap.exists()) {
      toast("Phòng đã đóng.");
      show("home");
      return;
    }

    roomData = snap.val();

    if (roomData.status === "playing") {
      questionSet = roomData.questionIds
        .map(id => QUESTIONS.find(q => q.id === id))
        .filter(Boolean);

      show("battle");
      renderQuestion();
      startTimer();
    }

    if (roomData.status === "finished") {
      if (timerLoop) clearInterval(timerLoop);

      show("results");

      const result = document.querySelector(".result");

      if (result) {
        result.classList.add("victory");
      }

      if (!confettiPlayed) {
        launchConfetti();
        confettiPlayed = true;
      }

      renderRanks("finalRanks");
    }

    if (roomData.status === "lobby") {
      renderPlayers();
    }
  });

  playerUnsub = onValue(ref(db, `rooms/${roomId}/players`), snap => {
    playersData = snap.val() || {};

    renderPlayers();
    renderRanks("rankList");

    const me = playersData[uid];

    $("myScore").textContent = scoreOf(me);

    if (me?.skill) {
      currentSkill = skills.find(s => s.id === me.skill) || null;
    } else {
      currentSkill = null;
    }

    updateSkillUI();

    if (isHost && roomData?.status === "playing") {
      advanceIfReady();
    }
  });
}

// ==============================
// BẮT ĐẦU TRẬN
// ==============================

async function startGame() {
  if (!isHost) return;

  const snap = await get(ref(db, `rooms/${roomId}/players`));
  playersData = snap.val() || {};

  const q = shuffle(
    QUESTIONS.filter(q => q.correct !== null && q.correct !== undefined)
  ).slice(0, totalQuestions);

  if (q.length < totalQuestions) {
    message("lobbyMsg", "Chưa có đủ câu hỏi có đáp án đúng.");
    return;
  }

  confettiPlayed = false;
  questionSet = q;

  await update(ref(db, `rooms/${roomId}`), {
    status: "playing",
    questionIds: q.map(x => x.id),
    questionIndex: 0,
    deadline: Date.now() + questionSeconds * 1000
  });
}

// ==============================
// HIỂN THỊ CÂU HỎI
// ==============================

function renderQuestion() {
  if (!roomData || roomData.status !== "playing") return;

  const idx = roomData.questionIndex || 0;

  if (idx >= totalQuestions) {
    if (isHost) {
      update(ref(db, `rooms/${roomId}`), { status: "finished" });
    }
    return;
  }

  const q = questionSet[idx];
  if (!q) return;

  $("progress").textContent = `Câu ${idx + 1} / ${totalQuestions}`;
  $("question").textContent = q.question;

  const questionPanel = document.querySelector(".question-panel");

  if (questionPanel) {
    questionPanel.classList.remove("question-enter");
    void questionPanel.offsetWidth;
    questionPanel.classList.add("question-enter");
  }

  $("answers").innerHTML = Object.entries(q.options)
    .map(([k, v]) => `
      <button class="answer" data-answer="${escapeHtml(k)}">
        <span class="letter">${escapeHtml(k)}</span>${escapeHtml(v)}
      </button>
    `)
    .join("");

  $("feedback").textContent = "";
  answerLocked = false;

  document.querySelectorAll(".answer").forEach(button => {
    button.addEventListener("click", () => {
      submitAnswer(button.dataset.answer);
    });
  });

  const me = playersData[uid] || {};

  if (me.answered) {
    answerLocked = true;
    disableAnswers();
  }

  if ((idx + 1) % 3 === 0 && !me.skill && me.skillQuestion !== idx) {
    assignSkill(idx);
  }
}

function disableAnswers() {
  document.querySelectorAll(".answer").forEach(b => {
    b.disabled = true;
  });
}

// ==============================
// TỰ ĐỘNG CHUYỂN CÂU
// ==============================

async function advanceIfReady() {
  if (!isHost || advancing || !roomId || !db) return;

  advancing = true;

  try {
    const roomRef = ref(db, `rooms/${roomId}`);

    await runTransaction(roomRef, current => {
      if (!current || current.status !== "playing") return;

      const players = current.players || {};
      const playerList = Object.values(players);

      if (playerList.length === 0) return;

      const allAnswered = playerList.every(p => p.answered === true);
      const timedOut = Date.now() >= Number(current.deadline || 0);

      if (!allAnswered && !timedOut) return;

      const currentIndex = current.questionIndex || 0;
      const maxQuestions = current.questionIds?.length || totalQuestions;

      if (currentIndex + 1 >= maxQuestions) {
        current.status = "finished";
        return current;
      }

      current.questionIndex = currentIndex + 1;
      current.deadline = Date.now() + questionSeconds * 1000;

      Object.values(players).forEach(player => {
        player.answered = false;
      });

      return current;
    }, { applyLocally: false });

  } catch (error) {
    console.error("Lỗi chuyển câu:", error);
  } finally {
    advancing = false;
  }
}

// ==============================
// TRẢ LỜI CÂU HỎI
// ==============================

async function submitAnswer(letter) {
  if (answerLocked) return;

  answerLocked = true;
  disableAnswers();

  const idx = roomData.questionIndex;
  const q = questionSet[idx];
  const me = playersData[uid] || {};

  if (!q) {
    answerLocked = false;
    return;
  }

  const correct = letter === q.correct;

  const buttons = [...document.querySelectorAll(".answer")];

  const selectedButton = buttons.find(
    button => button.dataset.answer === letter
  );

  const correctButton = buttons.find(
    button => button.dataset.answer === String(q.correct)
  );

  const remain = Math.max(
    0,
    Math.ceil((roomData.deadline - Date.now()) / 1000)
  );

  let points = correct ? 100 + remain * 5 : 0;

  if (correct && me.skill === "double" && !me.skillUsed) {
    points *= 2;
  }

  if (correct && me.skill === "streak" && !me.skillUsed) {
    points += 80;
  }

  if (correct && me.skill === "lucky" && !me.skillUsed) {
    points += 30 + Math.floor(Math.random() * 71);
  }

  if (!correct && me.skill === "shield" && !me.skillUsed) {
    points = 25;
  }

  try {
    await update(ref(db, `rooms/${roomId}/players/${uid}`), {
      score: scoreOf(me) + points,
      answered: true,
      lastAnswer: letter,
      lastCorrect: correct,
      skillUsed: me.skill ? true : me.skillUsed
    });

    if (correct) {
      selectedButton?.classList.add("correct");
    } else {
      selectedButton?.classList.add("wrong");
      correctButton?.classList.add("correct");
    }

    if (points > 0) {
      showXPPop(points, selectedButton);
    }

    $("feedback").textContent = correct
      ? `Chính xác! +${points} XP. ${q.explanation || ""}`
      : `Chưa chính xác. Đáp án đúng: ${q.correct}. ${q.explanation || "Hãy xem lại kiến thức của câu này."}`;

  } catch (error) {
    console.error("Lỗi gửi câu trả lời:", error);

    $("feedback").textContent =
      "Không gửi được câu trả lời. Hãy kiểm tra kết nối!";

    answerLocked = false;

    document.querySelectorAll(".answer").forEach(b => {
      b.disabled = false;
    });
  }
}

// ==============================
// KỸ NĂNG NGẪU NHIÊN
// ==============================

async function assignSkill(idx) {
  const skill = skills[Math.floor(Math.random() * skills.length)];

  await update(ref(db, `rooms/${roomId}/players/${uid}`), {
    skill: skill.id,
    skillUsed: false,
    skillQuestion: idx,
    answered: false
  });

  toast(`${skill.icon} Kỹ năng mới: ${skill.name}`);
}

function updateSkillUI() {
  const s = currentSkill;

  $("skillName").textContent = s
    ? `${s.icon} ${s.name}`
    : "Chưa nhận kỹ năng";

  $("skillDesc").textContent = s
    ? s.desc
    : "Kỹ năng xuất hiện ngẫu nhiên sau mỗi 3 câu.";

  const me = playersData[uid] || {};

  $("skillBtn").disabled = !s || !!me.skillUsed;

  $("skillBtn").textContent = me.skillUsed
    ? "ĐÃ SỬ DỤNG"
    : "DÙNG KỸ NĂNG";
}

async function useSkill() {
  const me = playersData[uid] || {};

  if (!me.skill || me.skillUsed || me.answered) return;

  const s = skills.find(x => x.id === me.skill);

  if (me.skill === "time") {
    await update(ref(db, `rooms/${roomId}`), {
      deadline: (roomData.deadline || Date.now()) + 8000
    });

  } else if (me.skill === "fifty") {
    const q = questionSet[roomData.questionIndex];

    const wrong = shuffle(
      Object.keys(q.options).filter(k => k !== q.correct)
    ).slice(0, 2);

    wrong.forEach(k => {
      const button = [...document.querySelectorAll(".answer")]
        .find(b => b.dataset.answer === k);

      if (button) button.style.visibility = "hidden";
    });
  }

  await update(ref(db, `rooms/${roomId}/players/${uid}`), {
    skillUsed: true
  });

  toast(`${s.icon} Đã sử dụng ${s.name}`);
  updateSkillUI();
}

// ==============================
// ĐỒNG HỒ ĐẾM NGƯỢC
// ==============================

function startTimer() {
  if (timerLoop) clearInterval(timerLoop);

  timerLoop = setInterval(() => {
    if (!roomData || roomData.status !== "playing") return;

    const remain = Math.max(
      0,
      Math.ceil((roomData.deadline - Date.now()) / 1000)
    );

    $("timer").textContent = remain;

    $("timer").classList.toggle(
      "urgent",
      remain <= 5 && remain > 0
    );

    if (isHost && remain === 0) {
      advanceIfReady();
    }
  }, 250);
}

// ==============================
// RỜI PHÒNG
// ==============================

async function leaveRoom() {
  if (roomUnsub) roomUnsub();
  if (playerUnsub) playerUnsub();

  if (timerLoop) {
    clearInterval(timerLoop);
    timerLoop = null;
  }

  if (db && roomId && uid) {
    if (isHost) {
      await remove(ref(db, `rooms/${roomId}`));
    } else {
      await remove(ref(db, `rooms/${roomId}/players/${uid}`));
    }
  }

  roomId = null;
  roomData = null;
  playersData = {};
  show("home");
}

// ==============================
// CÁC NÚT BẤM
// ==============================

$("createBtn").addEventListener("click", createRoom);
$("joinBtn").addEventListener("click", joinRoom);
$("startBtn").addEventListener("click", startGame);
$("copyBtn").addEventListener("click", () => {
  navigator.clipboard.writeText(roomId)
    .then(() => toast("Đã sao chép mã phòng!"))
    .catch(() => toast("Không sao chép được mã phòng."));
});
$("leaveBtn").addEventListener("click", leaveRoom);
$("skillBtn").addEventListener("click", useSkill);

$("homeBtn").addEventListener("click", () => {
  roomId = null;
  show("home");
});

$("codeInput").addEventListener("input", e => {
  e.target.value = e.target.value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
});
