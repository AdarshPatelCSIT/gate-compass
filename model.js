(function(root){
'use strict';
const subjects = [
['General Aptitude','GA','#b18b42','Verbal aptitude|Quantitative aptitude|Analytical reasoning|Spatial aptitude|Data interpretation'],
['Engineering Mathematics','MA','#9886d9','Propositional & first-order logic|Sets, relations & functions|Partial orders & lattices|Groups & monoids|Graphs & connectivity|Combinatorics|Recurrence relations|Matrices & determinants|Eigenvalues & eigenvectors|Linear equations & LU decomposition|Calculus & extrema|Probability & distributions|Statistics & Bayes theorem'],
['Digital Logic','DL','#df8b65','Number systems & representation|Boolean algebra|K-maps & minimization|Combinational circuits|Sequential circuits|Arithmetic circuits|Computer arithmetic'],
['Computer Organization','CO','#647fc4','Machine instructions & addressing|ALU & datapath|Control unit|Pipelining & hazards|Cache memory|Main & secondary memory|I/O & interrupts|DMA'],
['Programming & Data Structures','DS','#4f9f9b','C programming & pointers|Recursion|Arrays & strings|Linked lists|Stacks & queues|Trees & BST|Binary heaps|Graphs'],
['Algorithms','AL','#cf7ea4','Asymptotic analysis|Recurrence analysis|Searching & sorting|Hashing|Divide and conquer|Greedy algorithms|Dynamic programming|Graph traversals|Minimum spanning trees|Shortest paths'],
['Theory of Computation','TC','#8b9ac8','Regular expressions & languages|DFA & NFA|Minimization & equivalence|Pumping lemma|Context-free grammars|Pushdown automata|Turing machines|Decidability & undecidability'],
['Compiler Design','CD','#ad9460','Lexical analysis|Parsing|Syntax-directed translation|Runtime environments|Intermediate code generation|Code optimization|Data flow analysis'],
['Operating Systems','OS','#39a991','Processes & threads|System calls|CPU scheduling|Inter-process communication|Synchronization|Deadlocks|Memory management|Paging & segmentation|Virtual memory & page replacement|File systems'],
['Databases','DB','#6b93e8','ER model|Relational model & algebra|Tuple calculus|SQL queries|Integrity constraints|Functional dependencies|Normalization|File organization & indexing|Transactions & ACID|Concurrency control'],
['Computer Networks','CN','#aa82c7','Layering & protocol stacks|Switching|Framing & error detection|MAC & Ethernet|IP addressing & subnetting|Routing algorithms|ARP, DHCP, ICMP & NAT|TCP & UDP|Congestion & flow control|DNS, HTTP, SMTP & FTP']
];
const uid=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
const dateKey=(d=new Date())=>{let x=new Date(d);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')};
const shiftDate=(date,n)=>{let d=new Date(date+'T12:00:00');d.setDate(d.getDate()+n);return dateKey(d)};
const daysBetween=(a,b)=>Math.round((Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/86400000);
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
function seed(){return subjects.map(([name,code,color,list],i)=>({id:'s'+i,name,code,color,topics:list.split('|').map((name,j)=>({id:'s'+i+'t'+j,name,status:0,level:0,due:'',revisions:0,pyq:0,notes:''}))}))}
function profile(name='Learner',paper='CS'){return {id:uid(),name,paper,exam:'2027-02-06',daily:240,goal:50,subjects:paper==='CS'?seed():[],tasks:[],sessions:[],mocks:[],mistakes:[],timer:{duration:25,remaining:1500,end:0,subject:''}}}
function defaults(){let p=profile();return {version:1,active:p.id,theme:'light',profiles:[p]}}
const topics=p=>p.subjects.flatMap(s=>s.topics.map(t=>({...t,subject:s.name,subjectId:s.id,color:s.color})));
function progress(ts){return ts.length?Math.round(ts.filter(t=>t.status>=2).length/ts.length*100):0}
const minutes=(p,date)=>p.sessions.filter(s=>s.date===date).reduce((n,s)=>n+s.minutes,0);
function streak(p,today=dateKey()){let n=0,d=minutes(p,today)>0?today:shiftDate(today,-1);while(minutes(p,d)>0){n++;d=shiftDate(d,-1)}return n}
function due(p,today=dateKey()){return topics(p).filter(t=>t.status>=2&&t.due&&t.due<=today).sort((a,b)=>a.due.localeCompare(b.due))}
function setStatus(t,status,today=dateKey()){t.status=status;if(status>=2&&!t.due){t.due=shiftDate(today,1)}if(status<2){t.due='';t.revisions=0}}
function revise(t,today=dateKey()){const intervals=[3,7,14,30,45,60];t.revisions=(t.revisions||0)+1;t.status=3;t.due=shiftDate(today,intervals[Math.min(t.revisions-1,intervals.length-1)])}
function stats(p,today=dateKey()){let ts=topics(p),completed=ts.filter(t=>t.status>=2).length;return {total:ts.length,completed,progress:progress(ts),minutes:minutes(p,today),streak:streak(p,today),due:due(p,today).length,pyqs:ts.reduce((n,t)=>n+t.pyq,0),days:daysBetween(today,p.exam),totalMinutes:p.sessions.reduce((n,s)=>n+s.minutes,0),best:p.mocks.length?Math.max(...p.mocks.map(m=>m.score/m.max*100)):null}}
const number=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
const str=(s,max=1000)=>typeof s==='string'&&s.length<=max;
const arr=(a,max)=>Array.isArray(a)&&a.length<=max;
const ident=s=>str(s,100)&&/^[a-zA-Z0-9_-]+$/.test(s);
function validate(v){
 if(!v||v.version!==1||!arr(v.profiles,30)||!v.profiles.length||!ident(v.active)||!['light','dark'].includes(v.theme))return false;
 const ids=new Set();
 for(const p of v.profiles){
 if(!p||!ident(p.id)||ids.has(p.id)||!str(p.name,60)||!p.name.trim()||!str(p.paper,30)||!validDate(p.exam)||!number(p.daily,1,1440)||!number(p.goal,0,100)||!arr(p.subjects,100)||!arr(p.tasks,10000)||!arr(p.sessions,10000)||!arr(p.mocks,10000)||!arr(p.mistakes,10000))return false;
 ids.add(p.id); const itemIds=new Set();const unique=id=>ident(id)&&!itemIds.has(id)&&(itemIds.add(id),true);
 for(const s of p.subjects){if(!s||!unique(s.id)||!str(s.name,100)||!s.name.trim()||!str(s.code,10)||!/^#[0-9a-fA-F]{6}$/.test(s.color)||!arr(s.topics,1000))return false;
 for(const t of s.topics){if(!t||!unique(t.id)||!str(t.name,120)||!t.name.trim()||![0,1,2,3].includes(t.status)||![0,1,2,3].includes(t.level)||!(t.due===''||validDate(t.due))||!number(t.revisions,0,10000)||!number(t.pyq,0,100000)||!str(t.notes,4000))return false}}
 for(const t of p.tasks){if(!t||!unique(t.id)||!str(t.title,160)||!validDate(t.date)||!str(t.subject,100)||!['High','Normal','Low'].includes(t.priority)||typeof t.done!=='boolean')return false}
 for(const s of p.sessions){if(!s||!unique(s.id)||!str(s.subject,100)||!validDate(s.date)||!number(s.minutes,1,1440)||!str(s.notes,1000))return false}
 for(const m of p.mocks){if(!m||!unique(m.id)||!str(m.title,160)||!str(m.subject,100)||!validDate(m.date)||!number(m.max,1,10000)||!number(m.score,-m.max,m.max)||!number(m.correct,0,1000)||!number(m.wrong,0,1000)||!number(m.skipped,0,1000)||!str(m.notes,2000))return false}
 for(const m of p.mistakes){if(!m||!unique(m.id)||!str(m.title,160)||!str(m.subject,100)||!str(m.lesson,3000)||!['Concept','Calculation','Careless','Time management','Other'].includes(m.type)||typeof m.resolved!=='boolean'||!validDate(m.date))return false}
 const t=p.timer;if(!t||!number(t.duration,1,180)||!number(t.remaining,0,t.duration*60)||!number(t.end,0,9999999999999)||!str(t.subject,100))return false;
 }
 return ids.has(v.active);
}
const api={uid,dateKey,shiftDate,daysBetween,validDate,seed,profile,defaults,topics,progress,minutes,streak,due,setStatus,revise,stats,validate};
if(typeof module!=='undefined')module.exports=api;else root.Compass=api;
})(globalThis);
