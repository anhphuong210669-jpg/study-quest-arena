import { QUESTIONS } from "./questions.js";
import { firebaseConfig, FIREBASE_READY } from "./firebase-config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, set, get, update, onValue, remove, runTransaction } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const $ = id => document.getElementById(id);
const screens = ["home","lobby","battle","results"];
const skills = [
 {id:"double",name:"Nhân đôi điểm",desc:"Câu đúng tiếp theo nhận gấp đôi điểm.",icon:"✨"},
 {id:"time",name:"Thêm thời gian",desc:"Cộng thêm 8 giây cho câu hiện tại.",icon:"⏳"},
 {id:"fifty",name:"Gợi ý 50:50",desc:"Ẩn hai đáp án sai ở câu hiện tại.",icon:"🔍"},
 {id:"streak",name:"Chuỗi tập trung",desc:"Nếu trả lời đúng câu tiếp theo, nhận thêm 80 điểm.",icon:"🔥"},
 {id:"shield",name:"Khiên bảo toàn",desc:"Giữ nguyên điểm hiện có nếu trả lời sai một câu.",icon:"🛡️"},
 {id:"lucky",name:"Vận may",desc:"Cơ hội nhận thêm 30–100 điểm khi trả lời đúng.",icon:"🍀"}
];
let app,auth,db,uid,roomId,isHost=false,roomUnsub=null,playerUnsub=null,roomData=null,playersData={},currentSkill=null,skillUsed=false,answerLocked=false,localDeadline=0,timerLoop=null,questionSet=[],myName="Player",advancing=false;
const totalQuestions=10, questionSeconds=20;
function show(id){screens.forEach(s=>$(s).classList.toggle("active",s===id))}
function message(id,text){$(id).textContent=text}
function toast(text){$("toast").textContent=text;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),2200)}
function shuffle(a){return [...a].sort(()=>Math.random()-.5)}
function code(){return Math.random().toString(36).slice(2,8).toUpperCase()}
function scoreOf(p){return Number(p?.score||0)}
function sortedPlayers(){return Object.entries(playersData).sort((a,b)=>scoreOf(b[1])-scoreOf(a[1]))}
function renderPlayers(){const list=sortedPlayers();$("playerCount").textContent=`${list.length}/10`;$("players").innerHTML=list.map(([id,p],i)=>`<div class="player"><span class="avatar">${(p.name||"?").slice(0,1).toUpperCase()}</span><span>${escapeHtml(p.name||"Player")}${p.host?" 👑":""}</span></div>`).join("")}
function renderRanks(target){const list=sortedPlayers();$(target).innerHTML=list.map(([id,p],i)=>`<div class="rank-row"><span class="rank-no">${["🥇","🥈","🥉"][i]||i+1}</span><span>${escapeHtml(p.name||"Player")}${id===uid?" (Bạn)":""}</span><strong>${scoreOf(p)} XP</strong></div>`).join("")}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
async function boot(){if(!FIREBASE_READY){message("homeMsg","Bạn cần kết nối Firebase theo hướng dẫn trong README trước khi chơi multiplayer.");return false}try{app=initializeApp(firebaseConfig);auth=getAuth(app);const cred=await signInAnonymously(auth);uid=cred.user.uid;db=getDatabase(app);return true}catch(e){message("homeMsg","Không kết nối được Firebase: "+e.message);return false}}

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
      message("homeMsg", "Cần ít nhất 10 câu hỏi có đáp án đúng trong questions.js.");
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
    console.error("Lỗi tạo phòng:", error);
    message("homeMsg", "Không tạo được phòng: " + error.message);
  }
}

async function joinRoom(){if(!await boot())return;myName=$("nameInput").value.trim()||"Player";roomId=$("codeInput").value.trim().toUpperCase();if(!roomId){message("homeMsg","Hãy nhập mã phòng.");return}const snap=await get(ref(db,`rooms/${roomId}`));if(!snap.exists()){message("homeMsg","Không tìm thấy phòng. Kiểm tra lại mã nhé.");return}const room=snap.val();const count=Object.keys(room.players||{}).length;if(room.status!=="lobby"){message("homeMsg","Trận đấu đã bắt đầu, không thể tham gia.");return}if(count>=10){message("homeMsg","Phòng đã đủ 10 người.");return}await set(ref(db,`rooms/${roomId}/players/${uid}`),{name:myName,score:0,host:false,joinedAt:Date.now(),skill:null,skillUsed:false,answered:false});isHost=false;enterRoom()}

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
      updateSkillUI();
    } else {
      currentSkill = null;
      updateSkillUI();
    }

    // Kiểm tra ngay khi danh sách người chơi thay đổi
    if (isHost && roomData?.status === "playing") {
      advanceIfReady();
    }
  });
}
async function startGame(){if(!isHost)return;const snap=await get(ref(db,`rooms/${roomId}/players`));playersData=snap.val()||{};const q=shuffle(QUESTIONS.filter(q=>q.correct!==null)).slice(0,totalQuestions);if(q.length<totalQuestions){message("lobbyMsg","Chưa có đủ câu hỏi đã nhập đáp án đúng. Mở questions.js và điền correct cho ít nhất 10 câu.");return}questionSet=q;await update(ref(db,`rooms/${roomId}`),{status:"playing",questionIds:q.map(x=>x.id),questionIndex:0,deadline:Date.now()+questionSeconds*1000});}
function renderQuestion(){if(!roomData||roomData.status!=="playing")return;const idx=roomData.questionIndex||0;if(idx>=totalQuestions){if(isHost)update(ref(db,`rooms/${roomId}`),{status:"finished"});return}const q=questionSet[idx];if(!q)return;$("progress").textContent=`Câu ${idx+1} / ${totalQuestions}`;$("question").textContent=q.question;$("answers").innerHTML=Object.entries(q.options).map(([k,v])=>`<button class="answer" data-answer="${k}"><span class="letter">${k}</span>${escapeHtml(v)}</button>`).join("");$("feedback").textContent="";answerLocked=false;document.querySelectorAll(".answer").forEach(b=>b.addEventListener("click",()=>submitAnswer(b.dataset.answer)));const me=playersData[uid]||{};if(me.answered){answerLocked=true;disableAnswers()}if((idx+1)%3===0&&!me.skill&&me.skillQuestion!==idx){assignSkill(idx)}}
function disableAnswers(){document.querySelectorAll(".answer").forEach(b=>b.disabled=true)}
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

      // Chưa ai trả lời hết và vẫn còn thời gian
      if (!allAnswered && !timedOut) return;

      const currentIndex = current.questionIndex || 0;
      const maxQuestions = current.questionIds?.length || totalQuestions;

      // Đã hoàn thành câu cuối
      if (currentIndex + 1 >= maxQuestions) {
        current.status = "finished";
        return current;
      }

      // Chuyển sang câu tiếp theo
      current.questionIndex = currentIndex + 1;
      current.deadline = Date.now() + questionSeconds * 1000;

      // Mở khóa trả lời cho tất cả người chơi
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


// Xử lý câu trả lời
async function submitAnswer(letter) {
  if (answerLocked) return;

  answerLocked = true;
  disableAnswers();

  const idx = roomData.questionIndex;
  const q = questionSet[idx];
  const me = playersData[uid] || {};

  const correct = letter === q.correct;
  const remain = Math.max(
    0,
    Math.ceil((roomData.deadline - Date.now()) / 1000)
  );

  let points = correct ? 100 + remain * 5 : 0;

  if (correct && me.skill === "double" && !me.skillUsed) points *= 2;
  if (correct && me.skill === "streak" && !me.skillUsed) points += 80;
  if (correct && me.skill === "lucky" && !me.skillUsed) {
    points += 30 + Math.floor(Math.random() * 71);
  }
  if (!correct && me.skill === "shield" && !me.skillUsed) points = 25;

  try {
    await update(ref(db, `rooms/${roomId}/players/${uid}`), {
      score: scoreOf(me) + points,
      answered: true,
      lastAnswer: letter,
      lastCorrect: correct,
      skillUsed: me.skill ? true : me.skillUsed
    });

    $("feedback").textContent = correct
      ? `Chính xác! +${points} XP. ${q.explanation || ""}`
      : `Chưa chính xác. Đáp án đúng: ${q.correct}. ${q.explanation || "Hãy xem lại kiến thức của câu này."}`;

  } catch (error) {
    console.error("Lỗi gửi câu trả lời:", error);
    $("feedback").textContent = "Không gửi được câu trả lời. Hãy kiểm tra kết nối!";
    answerLocked = false;
  }
}

async function assignSkill(idx){const skill=skills[Math.floor(Math.random()*skills.length)];await update(ref(db,`rooms/${roomId}/players/${uid}`),{skill:skill.id,skillUsed:false,skillQuestion:idx,answered:false});toast(`${skill.icon} Kỹ năng mới: ${skill.name}`)}
function updateSkillUI(){const s=currentSkill;$("skillName").textContent=s?`${s.icon} ${s.name}`:"Chưa nhận kỹ năng";$("skillDesc").textContent=s?s.desc:"Kỹ năng xuất hiện ngẫu nhiên sau mỗi 3 câu.";const me=playersData[uid]||{};$("skillBtn").disabled=!s||!!me.skillUsed;$("skillBtn").textContent=me.skillUsed?"ĐÃ SỬ DỤNG":"DÙNG KỸ NĂNG"}
async function useSkill(){const me=playersData[uid]||{};if(!me.skill||me.skillUsed)return;const s=skills.find(x=>x.id===me.skill);if(me.skill==="time"){await update(ref(db,`rooms/${roomId}`),{deadline:(roomData.deadline||Date.now())+8000})}else if(me.skill==="fifty"){const q=questionSet[roomData.questionIndex];const wrong=shuffle(Object.keys(q.options).filter(k=>k!==q.correct)).slice(0,2);wrong.forEach(k=>{const b=document.querySelector(`[data-answer="${k}"]`);if(b)b.style.visibility="hidden"})}await update(ref(db,`rooms/${roomId}/players/${uid}`),{skillUsed:true});toast(`${s.icon} Đã sử dụng ${s.name}`);updateSkillUI()}
function startTimer() {
  if (timerLoop) clearInterval(timerLoop);

  timerLoop = setInterval(() => {
    if (!roomData || roomData.status !== "playing") return;

    const remain = Math.max(
      0,
      Math.ceil((roomData.deadline - Date.now()) / 1000)
    );

    $("timer").textContent = remain;

    if (isHost && remain === 0) {
      advanceIfReady();
    }
  }, 250);
}async function leaveRoom(){if(roomUnsub)roomUnsub();if(playerUnsub)playerUnsub();if(db&&roomId&&uid){if(isHost)await remove(ref(db,`rooms/${roomId}`));else await remove(ref(db,`rooms/${roomId}/players/${uid}`))}roomId=null;show("home")}
$("createBtn").addEventListener("click",createRoom);$("joinBtn").addEventListener("click",joinRoom);$("startBtn").addEventListener("click",startGame);$("copyBtn").addEventListener("click",()=>navigator.clipboard.writeText(roomId).then(()=>toast("Đã sao chép mã phòng!")));$("leaveBtn").addEventListener("click",leaveRoom);$("skillBtn").addEventListener("click",useSkill);$("homeBtn").addEventListener("click",()=>{roomId=null;show("home")});$("codeInput").addEventListener("input",e=>e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,""));
