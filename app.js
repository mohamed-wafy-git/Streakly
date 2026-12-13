/* ---------- Helpers ---------- */
const $=(s,e=document)=>e.querySelector(s);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const z=n=>String(n).padStart(2,"0");
const fmt=d=>d.getFullYear()+"-"+z(d.getMonth()+1)+"-"+z(d.getDate());
const dateOf=o=>{const d=S.date?new Date(S.date+"T12:00:00"):new Date();d.setHours(12);d.setDate(d.getDate()+o);return d};
const D=o=>fmt(dateOf(o)), today=()=>D(0);
const parse=s=>new Date(s+"T12:00:00");
const diff=s=>Math.round((parse(s)-parse(today()))/864e5);
function toast(m){const t=$("#toast");t.textContent=m;t.classList.add("on");clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove("on"),2600)}

/* ---------- State (loaded from the API: groups, tasks, daily_top3, daily_log) ---------- */
const S={user:null,date:"",groups:[],tasks:[],top3:{},log:{},today:null,ready:false,booting:true};
const V={mode:"login",status:"all",group:"all",err:"",cd:0,authErr:"",authEmail:"",busy:false};
const task=id=>S.tasks.find(t=>t.id===id), group=id=>S.groups.find(g=>g.id===id);
const picks=()=>(S.top3[today()]||[]).map(task).filter(Boolean);
const dayDone=()=>{const p=picks();return p.length>0&&p.every(t=>t.done)};
const freezeLeft=()=>S.today?S.today.streak.freezeAvailable:true;
const streak=()=>S.today?S.today.streak.current:0;

/* ---------- API client: every request goes to the backend, cookies are sent automatically ---------- */
async function api(method,path,body){
 let res;
 try{res=await fetch("/api"+path,{method,credentials:"same-origin",headers:body?{"Content-Type":"application/json"}:{},body:body?JSON.stringify(body):undefined})}
 catch{throw new Error("Can’t reach the server. Check your connection.")}
 if(res.status===204)return null;
 let data=null;try{data=await res.json()}catch{}
 if(!res.ok){
  if(res.status===401&&S.user&&!path.startsWith("/auth/")){S.user=null;S.ready=false;render();throw new Error("Please log in again.")}
  throw new Error((data&&data.error&&data.error.message)||"Something went wrong.")}
 return data}
const mapTask=t=>({id:t.id,title:t.title,group:t.groupId||"",due:t.dueDate||"",done:t.completed,blk:t.block?{day:t.block.date,start:t.block.startMin,len:t.block.lengthMin}:undefined});
function setUser(u){const n=(u.displayName||u.email.split("@")[0]).trim();S.user={name:n.charAt(0).toUpperCase()+n.slice(1),email:u.email,role:u.role}}
// Reloads everything the screens need, then redraws.
async function refresh(){
 const [t,g,td]=await Promise.all([api("GET","/tasks"),api("GET","/groups"),api("GET","/today")]);
 S.tasks=t.tasks.map(mapTask);S.groups=g.groups;S.today=td;S.date=td.date;
 S.top3={[td.date]:td.top3.map(x=>x.task.id)};
 S.log={};td.week.forEach(w=>{S.log[w.date]=w.status});
 S.ready=true;render()}

/* ---------- Reusable components ---------- */
const Chip=id=>{const g=group(id);return g?`<span class="chip ${g.type}">${esc(g.name)}</span>`:""};
const Blk=t=>t.blk?`<span class="chip tm">${t.blk.day===today()?"":parse(t.blk.day).toLocaleDateString("en-GB",{weekday:"short"})+" "}${tm(t.blk.start)}</span>`:"";
const Due=t=>DueOnly(t)+Blk(t);
const DueOnly=t=>{if(!t.due)return"";const n=diff(t.due);
 if(n<0&&!t.done)return`<span class="late">Overdue</span>`;
 return`<span>${n===0?"Due today":n===1?"Due tomorrow":"Due "+parse(t.due).toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short"})}</span>`};
const Check=t=>`<button class="check" data-act="toggle" data-id="${t.id}" aria-label="${t.done?"Mark as not done":"Mark as done"}">&#10003;</button>`;
const Empty=(h,p,btn)=>`<div class="empty"><b>${h}</b>${p}${btn||""}</div>`;
const groupOpts=sel=>`<option value="">No group</option>`+S.groups.map(g=>`<option value="${g.id}" ${g.id===sel?"selected":""}>${esc(g.name)}</option>`).join("");
function modal(title,body,label,onSubmit,danger){
 const m=$("#modal");m.innerHTML=`<div class="mb" data-act="close"></div><form class="md"><h3>${title}</h3>${body}<div class="ma"><button type="button" class="btn sec" data-act="close">Cancel</button>${label?`<button class="btn ${danger?"dng":""}">${label}</button>`:""}</div></form>`;
 m.hidden=false;const f=$("form",m);f.onsubmit=e=>{e.preventDefault();onSubmit&&Promise.resolve(onSubmit(new FormData(f))).catch(err=>toast(err.message||"Something went wrong."))};const i=$("input,select",m);i&&i.focus()}
const closeModal=()=>{const m=$("#modal");m.hidden=true;m.innerHTML=""};

/* ---------- Pages ---------- */
function LoginPage(){const su=V.mode==="signup";
 return`<div class="auth"><div class="card"><h1>Streakly</h1><p class="sub" style="text-align:center">Plan three things a day. Keep your streak alive.</p>
 <div class="tabs" style="justify-content:center"><button class="tab ${su?"":"on"}" data-act="mode" data-m="login">Log in</button><button class="tab ${su?"on":""}" data-act="mode" data-m="signup">Sign up</button></div>
 <form id="login">${su?`<label>Your name</label><input name="name" placeholder="Sara Ahmed" autocomplete="name">`:""}
 <label>University email</label><input name="email" type="email" placeholder="sara@university.edu" autocomplete="email" value="${esc(V.authEmail)}" required>
 <label>Password</label><input name="pw" type="password" minlength="8" maxlength="128" placeholder="At least 8 characters" autocomplete="${su?"new-password":"current-password"}" required>
 ${V.authErr?`<div class="err" role="alert">${esc(V.authErr)}</div>`:""}<div class="ma" style="margin-top:18px"><button class="btn" style="width:100%">${su?"Create account":"Log in"}</button></div></form>
 </div></div>`}

function TodayPage(){
 const open=S.tasks.filter(t=>!t.done),p=picks(),done=dayDone(),n=streak(),h=new Date().getHours();
 const week=[-6,-5,-4,-3,-2,-1,0].map(o=>{const s=o===0?(done?"completed":"pending"):(S.log[D(o)]||"");
  return`<div class="day"><div class="dot ${s}" title="${s||"no record"}"></div>${dateOf(o).toLocaleDateString("en-GB",{weekday:"short"})}</div>`}).join("");
 const slots=[0,1,2].map(i=>{const t=p[i];return t?`<div class="slot ${t.done?"done":""}"><span class="num">${i+1}</span>${Check(t)}<div class="grow"><div class="ttl">${esc(t.title)}</div><div class="meta">${Chip(t.group)}${Due(t)}</div></div><button class="icon" data-act="unpin" data-id="${t.id}" title="Remove from Top 3" aria-label="Remove from Top 3">&#10005;</button></div>`
  :`<button class="slot e" data-act="pick"><span class="num">${i+1}</span>Pick a task for today</button>`}).join("");
 return`<h1>${h<12?"Good morning":h<18?"Good afternoon":"Good evening"}, ${esc(S.user.name)}</h1><p class="sub">${dateOf(0).toLocaleDateString("en-GB",{weekday:"long",day:"numeric",month:"long"})}</p>
 <div class="card streak"><div class="big">${n}<small>day streak</small></div><div><p style="margin:0 0 8px;font-weight:600">${done?"Day complete. Your streak is safe.":p.length?"Finish your Top 3 to add today to your streak.":"Pick up to 3 tasks to start today’s streak."}</p><span class="pill ${freezeLeft()?"":"used"}">${freezeLeft()?"1 streak freeze available this week":"Freeze used this week"}</span></div><div class="week">${week}</div></div>
 <div class="card"><div class="ch"><h3>Today’s Top 3</h3><span class="pill ${done?"ok":""}">${p.filter(t=>t.done).length} of ${Math.max(p.length,3)} done</span></div>${slots}
 ${open.length===0&&!p.length?Empty("No open tasks yet","Add a task first, then pick your Top 3.",`<br><a class="btn" style="text-decoration:none;display:inline-block" href="#tasks">Add a task</a>`):""}</div>
 <div class="stats"><div class="stat"><b>${open.length}</b><span>Open tasks</span></div><div class="stat"><b>${open.filter(t=>t.due&&diff(t.due)>=0&&diff(t.due)<7).length}</b><span>Due in 7 days</span></div><div class="stat"><b style="color:var(--rd)">${open.filter(t=>t.due&&diff(t.due)<0).length}</b><span>Overdue</span></div></div>`}

function TasksPage(){
 let list=S.tasks.filter(t=>(V.status==="all"||(V.status==="done")===t.done)&&(V.group==="all"||(V.group==="none"?!t.group:t.group===V.group)));
 list.sort((a,b)=>a.done-b.done||(a.due||"9").localeCompare(b.due||"9"));
 const pinned=(S.top3[today()]||[]);
 const rows=list.map(t=>`<div class="row ${t.done?"done":""}">${Check(t)}<div class="grow"><div class="ttl">${esc(t.title)}</div><div class="meta">${Chip(t.group)}${Due(t)}</div></div>
  <button class="icon ${pinned.includes(t.id)?"on":""}" data-act="pin" data-id="${t.id}" title="${pinned.includes(t.id)?"Remove from Top 3":"Add to Today’s Top 3"}" aria-label="Toggle Top 3">${pinned.includes(t.id)?"&#9733;":"&#9734;"}</button>
  <button class="icon" data-act="edit" data-id="${t.id}" title="Edit task" aria-label="Edit task">&#9998;</button><button class="icon" data-act="del" data-id="${t.id}" title="Delete task" aria-label="Delete task">&#10005;</button></div>`).join("");
 const tab=(v,l)=>`<button class="tab ${V.status===v?"on":""}" data-act="fs" data-v="${v}">${l}</button>`;
 return`<h1>All tasks</h1><p class="sub">Everything on your plate, across every course and goal.</p>
 <div class="card"><form id="addtask" class="add"><div><label>New task</label><input name="title" placeholder="What needs doing?" maxlength="200"></div><div><label>Due date</label><input name="due" type="date"></div><div><label>Group</label><select name="group">${groupOpts("")}</select></div><button class="btn">Add task</button></form>${V.err?`<div class="err">${V.err}</div>`:""}</div>
 <div class="tabs">${tab("all","All")}${tab("open","Open")}${tab("done","Done")}<select id="gf" aria-label="Filter by group"><option value="all">All groups</option><option value="none" ${V.group==="none"?"selected":""}>No group</option>${S.groups.map(g=>`<option value="${g.id}" ${V.group===g.id?"selected":""}>${esc(g.name)}</option>`).join("")}</select></div>
 ${rows||Empty(S.tasks.length?"Nothing matches these filters":"You’re all clear",S.tasks.length?"Try a different filter.":"Add your first task above to get started.")}`}

function GroupsPage(){
 const cards=S.groups.map(g=>{const ts=S.tasks.filter(t=>t.group===g.id),d=ts.filter(t=>t.done).length,pc=ts.length?Math.round(d/ts.length*100):0;
  return`<div class="card"><div class="ch"><h3>${esc(g.name)}</h3><span class="chip ${g.type}">${g.type==="course"?"Course":"Goal"}</span></div>
  <div class="bar" role="progressbar" aria-valuenow="${pc}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pc}%"></i></div>
  <div class="meta">${ts.length?`${d} of ${ts.length} tasks done (${pc}%)`:"No tasks yet"}</div>
  <div class="ma" style="justify-content:flex-start"><button class="btn sec" data-act="viewg" data-id="${g.id}">View tasks</button><button class="btn sec" data-act="delg" data-id="${g.id}">Delete</button></div></div>`}).join("");
 return`<div class="ch"><div><h1>Groups</h1><p class="sub" style="margin:0">Courses and goals, with progress at a glance.</p></div><button class="btn" data-act="newg">New group</button></div><br>
 ${cards?`<div class="gg">${cards}</div>`:Empty("No groups yet","Create a course or a goal to organise your tasks.",`<br><button class="btn" data-act="newg">Create a group</button>`)}`}

/* ---------- Schedule: time blocks (task.blk = {day, start, len}, minutes from midnight) ---------- */
const H0=420,H1=1320,tm=m=>z(Math.floor(m/60))+":"+z(m%60),mins=s=>{const[h,m]=s.split(":").map(Number);return h*60+m};
const fmtDur=m=>((m>=60?Math.floor(m/60)+"h ":"")+(m%60?m%60+"m":"")).trim();
const blocks=day=>S.tasks.filter(t=>t.blk&&t.blk.day===day).sort((a,b)=>a.blk.start-b.blk.start);
const clash=(day,s,l,skip)=>blocks(day).some(t=>t.id!==skip&&s<t.blk.start+t.blk.len&&t.blk.start<s+l);
function nextFree(day,len,skip){for(let s=540;s+len<=H1;s+=30)if(!clash(day,s,len,skip))return s;for(let s=H0;s+len<=H1;s+=30)if(!clash(day,s,len,skip))return s;return H0}
function CalendarPage(){
 const day=D(V.cd),bs=blocks(day),total=bs.reduce((a,t)=>a+t.blk.len,0),now=new Date(),nm=now.getHours()*60+now.getMinutes();
 const hrs=[];for(let m=H0;m<H1;m+=60)hrs.push(`<div class="hr" style="top:${m-H0}px"><span>${tm(m)}</span></div>`);
 const items=bs.map(t=>`<button class="blk ${t.group?group(t.group).type:"none"} ${t.done?"done":""}" data-act="bedit" data-id="${t.id}" style="top:${t.blk.start-H0}px;height:${t.blk.len}px"><b>${esc(t.title)}</b><small>${tm(t.blk.start)} to ${tm(t.blk.start+t.blk.len)}</small></button>`).join("");
 const un=S.tasks.filter(t=>!t.done&&!t.blk).sort((a,b)=>(a.due||"9").localeCompare(b.due||"9")).map(t=>`<div class="row"><div class="grow"><div class="ttl">${esc(t.title)}</div><div class="meta">${Chip(t.group)}${DueOnly(t)}</div></div><button class="btn sec sm" data-act="sched" data-id="${t.id}">Schedule</button></div>`).join("");
 return`<div class="ch"><div><h1>Schedule</h1><p class="sub" style="margin:0">Block out when you will do each task.</p></div><button class="btn" data-act="plan">Plan my Top 3</button></div><br>
 <div class="tabs"><button class="tab" data-act="cal" data-d="-1" aria-label="Previous day">&#8249;</button><button class="tab ${V.cd===0?"on":""}" data-act="cal" data-d="0">Today</button><button class="tab" data-act="cal" data-d="1" aria-label="Next day">&#8250;</button><b style="margin-left:8px">${dateOf(V.cd).toLocaleDateString("en-GB",{weekday:"long",day:"numeric",month:"long"})}</b><span class="pill" style="margin-left:auto">${bs.length?fmtDur(total)+" planned in "+bs.length+" block"+(bs.length>1?"s":""):"Nothing planned"}</span></div>
 <div class="calg"><div class="card" style="padding:0"><div class="cscroll"><div class="cal" data-act="slot">${hrs.join("")}${V.cd===0&&nm>=H0&&nm<H1?`<div class="now" style="top:${nm-H0}px"></div>`:""}${items}${bs.length?"":`<div class="empty" style="position:absolute;inset:90px 0 auto;pointer-events:none"><b>Nothing scheduled</b>Click any time slot to add a block, or use Plan my Top 3.</div>`}</div></div></div>
 <div class="card"><h3>To schedule</h3>${un||Empty("Everything is scheduled","Open tasks without a time block show up here.")}</div></div>`}
function blockModal(id,day,start,len){
 const t=id?task(id):null,open=S.tasks.filter(x=>!x.done);
 if(!t&&!open.length)return toast("No open tasks to schedule. Add one in All tasks.");
 const pick=t?`<input type="hidden" name="id" value="${id}">`:`<label>Task</label><select name="id">${open.map(x=>`<option value="${x.id}">${esc(x.title)}</option>`).join("")}</select>`;
 const extra=t&&t.blk?`<div class="ma" style="justify-content:flex-start"><button type="button" class="btn sec sm" data-act="bdone" data-id="${id}">${t.done?"Mark as not done":"Mark as done"}</button><button type="button" class="btn sec sm" data-act="unsched" data-id="${id}">Remove from schedule</button></div>`:"";
 modal(t?esc(t.title):"Schedule a task",pick+`<label>Day</label><input name="day" type="date" value="${day}" required><label>Start time</label><input name="start" type="time" step="900" value="${tm(start)}" required><label>Length</label><select name="len">${[15,30,45,60,90,120,180].map(l=>`<option value="${l}" ${l===len?"selected":""}>${fmtDur(l)}</option>`).join("")}</select>`+extra,"Save block",async f=>{
  const tid=f.get("id"),d=f.get("day"),s=mins(f.get("start")),l=+f.get("len");
  if(s<H0||s+l>H1)return toast("Pick a time between 07:00 and 22:00.");
  if(clash(d,s,l,tid))return toast("That time overlaps another block.");
  await api("PUT",`/tasks/${tid}/block`,{date:d,startMin:s,lengthMin:l});V.cd=diff(d);closeModal();await refresh();toast("Block saved")})}

/* ---------- Router and render ---------- */
const Pages={today:TodayPage,calendar:CalendarPage,tasks:TasksPage,groups:GroupsPage};
function render(){
 const app=$("#app");
 if(S.booting||(S.user&&!S.ready)){app.innerHTML=`<div class="auth"><div class="card"><div class="empty"><b>Loading your day…</b></div></div></div>`;return}
 if(!S.user){app.innerHTML=LoginPage();return}
 let r=(location.hash||"#today").slice(1);if(!Pages[r])r="today";
 const keep=$(".main")?$(".main").scrollTop:0,ks=$(".cscroll")?$(".cscroll").scrollTop:0;
 const nav=(k,i,l)=>`<a href="#${k}" class="${r===k?"on":""}"><span>${i}</span>${l}</a>`;
 app.innerHTML=`<div class="shell"><aside class="side"><div class="brand">Streakly</div><nav class="nav">${nav("today","&#9673;","Today")}${nav("calendar","&#9638;","Schedule")}${nav("tasks","&#9776;","All tasks")}${nav("groups","&#9707;","Groups")}</nav>
 <div class="me">${esc(S.user.name)}<button data-act="logout">Log out</button></div></aside><main class="main"><div class="wrap">${Pages[r]()}</div></main></div>`;
 $(".main").scrollTop=keep;if($(".cscroll"))$(".cscroll").scrollTop=ks}
window.addEventListener("hashchange",render);

/* ---------- Actions (each one calls the API, then reloads and redraws) ---------- */
const A={
 close:closeModal,
 cal(el){V.cd=el.dataset.d==="0"?0:V.cd+ +el.dataset.d;render()},
 slot(el,e){const y=e.clientY-el.getBoundingClientRect().top;blockModal("",D(V.cd),Math.min(H1-60,H0+Math.floor(y/30)*30),60)},
 bedit(el){const t=task(el.dataset.id);blockModal(t.id,t.blk.day,t.blk.start,t.blk.len)},
 sched(el){blockModal(el.dataset.id,D(V.cd),nextFree(D(V.cd),60),60)},
 async unsched(el){await api("DELETE",`/tasks/${el.dataset.id}/block`);closeModal();await refresh();toast("Removed from schedule")},
 bdone(el){closeModal();return A.toggle(el)},
 async plan(){const k=today(),ids=S.top3[k]||[];if(!ids.length)return toast("Pick your Top 3 on Today first.");
  const todo=ids.map(task).filter(t=>t&&!t.done&&!(t.blk&&t.blk.day===k));if(!todo.length)return toast("Your Top 3 is already scheduled.");
  for(const t of todo){const s=nextFree(k,60,t.id);await api("PUT",`/tasks/${t.id}/block`,{date:k,startMin:s,lengthMin:60});t.blk={day:k,start:s,len:60}}
  V.cd=0;await refresh();toast("Scheduled "+todo.length+" Top 3 task"+(todo.length>1?"s":"")+" into free time.")},
 mode(el){V.mode=el.dataset.m;V.authErr="";render()},
 async logout(){try{await api("POST","/auth/logout")}catch{}S.user=null;S.ready=false;S.today=null;S.tasks=[];S.groups=[];V.authErr="";render()},
 async toggle(el){const t=task(el.dataset.id),was=t.done;await api("PATCH","/tasks/"+t.id,{completed:!was});await refresh();if(!was&&dayDone())toast("Top 3 complete. Nice work!")},
 async unpin(el){await api("DELETE","/top3/"+el.dataset.id);await refresh()},
 async pin(el){const id=el.dataset.id,l=S.top3[today()]||[];
  if(l.includes(id)){await api("DELETE","/top3/"+id)}else{if(l.length>=3)return toast("Your Top 3 is full. Remove one first.");await api("POST","/top3",{taskId:id})}
  await refresh()},
 pick(){const used=S.top3[today()]||[],c=S.tasks.filter(t=>!t.done&&!used.includes(t.id));
  modal("Pick a task for today",c.length?c.map(t=>`<button type="button" class="pk" data-act="choose" data-id="${t.id}">${esc(t.title)}<div class="meta">${Chip(t.group)}${Due(t)}</div></button>`).join(""):Empty("No open tasks left","Add a new task in All tasks.",""),"",null)},
 async choose(el){await api("POST","/top3",{taskId:el.dataset.id});closeModal();await refresh()},
 fs(el){V.status=el.dataset.v;render()},
 edit(el){const t=task(el.dataset.id);
  modal("Edit task",`<label>Title</label><input name="title" value="${esc(t.title)}" maxlength="200" required><label>Due date</label><input name="due" type="date" value="${t.due||""}"><label>Group</label><select name="group">${groupOpts(t.group)}</select>`,"Save changes",async f=>{
   if(!f.get("title").trim())return;await api("PATCH","/tasks/"+t.id,{title:f.get("title").trim(),dueDate:f.get("due")||null,groupId:f.get("group")||null});closeModal();await refresh();toast("Task saved")})},
 async del(el){await api("DELETE","/tasks/"+el.dataset.id);await refresh();toast("Task deleted")},
 newg(){modal("New group",`<label>Name</label><input name="name" placeholder="e.g. Data Structures" maxlength="80" required><label>Type</label><select name="type"><option value="course">Course</option><option value="goal">Goal</option></select>`,"Create group",async f=>{
  const n=f.get("name").trim();if(!n)return;await api("POST","/groups",{name:n,type:f.get("type")});closeModal();await refresh();toast("Group created")})},
 viewg(el){V.group=el.dataset.id;V.status="all";location.hash="tasks"},
 delg(el){const g=group(el.dataset.id);modal("Delete “"+esc(g.name)+"”?","<p>Its tasks are kept and moved to No group.</p>","Delete group",async()=>{
  await api("DELETE","/groups/"+g.id);if(V.group===g.id)V.group="all";closeModal();await refresh();toast("Group deleted")},true)}};

document.addEventListener("click",e=>{const el=e.target.closest("[data-act]");if(!el||!A[el.dataset.act])return;
 if(el.type!=="submit")e.preventDefault();
 if(V.busy)return;V.busy=true;
 Promise.resolve().then(()=>A[el.dataset.act](el,e)).catch(err=>toast(err.message||"Something went wrong.")).finally(()=>{V.busy=false})});
document.addEventListener("change",e=>{if(e.target.id==="gf"){V.group=e.target.value;render()}});
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeModal()});
document.addEventListener("submit",e=>{const f=e.target;
 if(f.id==="login"){e.preventDefault();authSubmit(f)}
 if(f.id==="addtask"){e.preventDefault();addTask(f)}});

async function authSubmit(f){
 const d=new FormData(f),su=V.mode==="signup",email=String(d.get("email")).trim(),password=String(d.get("pw"));
 V.authEmail=email;V.authErr="";
 try{
  const name=su?String(d.get("name")||"").trim():"";
  const body=su?{email,password,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,...(name?{displayName:name}:{})}:{email,password};
  const r=await api("POST",su?"/auth/register":"/auth/login",body);
  setUser(r.user);V.authEmail="";location.hash="today";S.ready=false;render();await refresh();
 }catch(err){V.authErr=err.message;S.user=null;render()}}

async function addTask(f){
 const d=new FormData(f),t=String(d.get("title")).trim();
 if(!t){V.err="Give your task a title before adding it.";return render()}
 try{await api("POST","/tasks",{title:t,dueDate:d.get("due")||null,groupId:d.get("group")||null});V.err="";await refresh();toast("Task added")}
 catch(err){V.err=err.message;render()}}

// Start-up: if you are already logged in (cookie), go straight to the app.
(async()=>{
 try{const r=await api("GET","/auth/me");setUser(r.user);S.booting=false;await refresh()}
 catch{S.booting=false;S.user=null;render()}})();

