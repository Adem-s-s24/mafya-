const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static("public"));

let rooms = {};

function shuffle(a){
  return a.sort(()=>Math.random()-0.5);
}

function roles(n){
  let r = [];

  let mafias = Math.max(1, Math.floor(n/4));
  for(let i=0;i<mafias;i++) r.push("مافيا");

  r.push("مسعف");
  r.push("قناص");

  while(r.length < n){
    r.push("مواطن");
  }

  return shuffle(r);
}

// 🧠 AI Host بسيط
function aiHost(room){
  if(!room) return;

  if(room.phase === "night"){
    let alive = room.players.filter(p=>p.alive);
    room.lastAction = alive[Math.floor(Math.random()*alive.length)];
  }

  if(room.phase === "day"){
    let votes = room.votes;
    let max = Object.keys(votes).reduce((a,b)=>
      (votes[a]||0) > (votes[b]||0) ? a : b
    ,null);

    if(max){
      let p = room.players.find(x=>x.id===max);
      if(p) p.alive = false;
    }
  }
}

io.on("connection",(socket)=>{

  socket.on("createRoom",(roomId,mode,premium)=>{
    rooms[roomId] = {
      players:[],
      phase:"waiting",
      votes:{},
      mode,
      premium: premium || false
    };
  });

  socket.on("joinRoom",(roomId,name)=>{
    let room = rooms[roomId];
    if(!room) return;

    if(room.players.length >= 28) return;

    // 💰 premium check
    if(room.players.length >= 20 && !room.premium){
      socket.emit("error","Premium required 💰");
      return;
    }

    room.players.push({
      id:socket.id,
      name,
      alive:true,
      role:null
    });

    socket.join(roomId);

    io.to(roomId).emit("players",room.players);

    if(room.players.length >= 4 && room.phase === "waiting"){
      startGame(roomId);
    }
  });

  function startGame(roomId){
    let room = rooms[roomId];
    let r = roles(room.players.length);

    room.players.forEach((p,i)=>{
      p.role = r[i];
      io.to(p.id).emit("role",r[i]);
    });

    room.phase = "night";
    io.to(roomId).emit("phase","night");
  }

  socket.on("vote",(roomId,target)=>{
    let room = rooms[roomId];
    if(!room) return;

    room.votes[socket.id] = target;
    io.to(roomId).emit("votes",room.votes);
  });

  socket.on("nextPhase",(roomId)=>{
    let room = rooms[roomId];
    if(!room) return;

    aiHost(room);

    room.phase = room.phase === "night" ? "day" : "night";

    io.to(roomId).emit("phase",room.phase);
  });

  // 🎤 Voice signaling (WebRTC)
  socket.on("voice-join",(roomId)=>{
    socket.join(roomId);
    socket.to(roomId).emit("voice-user",socket.id);
  });

  socket.on("voice-signal",(data)=>{
    io.to(data.to).emit("voice-signal",{
      from:socket.id,
      signal:data.signal
    });
  });

});

server.listen(3000,()=>{
  console.log("🚀 Mafia Game Running");
});