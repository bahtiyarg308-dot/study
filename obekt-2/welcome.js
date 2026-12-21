import {esc} from './export.js';
const nameKey='obekt.greeting.name';
const seenKey='obekt.opened.v32';
let seen=false;
export function getName(){
  try{return (localStorage.getItem(nameKey)||'').trim().slice(0,40)}catch{return ''}
}
export function saveName(value){
  const name=value.trim().replace(/\s+/g,' ').slice(0,40);
  if(name)localStorage.setItem(nameKey,name);
  else localStorage.removeItem(nameKey);
}
export function greeting(hour=new Date().getHours()){
  const text=hour>=5&&hour<11?'Хәерле иртә':hour>=11&&hour<17?'Хәерле көн':
    hour>=17&&hour<22?'Хәерле кич':'Хәерле төн';
  const name=getName();
  return text+(name?', '+name:'')+'!';
}
export function welcome(){
  let animate=!seen;
  try{
    if(sessionStorage.getItem(seenKey))animate=false;
    sessionStorage.setItem(seenKey,'1');
  }catch{}
  seen=true;
  return `<div class="welcome-title${animate?' hello-once':''}">
    <header>
      <span class="brand"><img width="42" height="42" src="./logo.svg" alt="">Объект</span>
      <button type="button" class="name-button" data-action="profile" title="Настроить приветствие" aria-label="Настроить приветствие">
        <svg width="26" height="26" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
          <circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="9" r="3.1"/><path d="M5.5 18.5c2-5.8 11-5.8 13 0"/>
        </svg>
      </button>
    </header>
    <div id="greeting" lang="tt">${esc(greeting())}</div>
    <svg class="welcome-line" width="96" height="16" viewBox="0 0 96 16" aria-hidden="true" fill="none" stroke-linecap="round" stroke-width="2.4">
      <path d="M2 14H35V2" stroke="#165d48" pathLength="1"/>
      <path d="M35 2A12 12 0 0 1 47 14H94" stroke="#c08430" pathLength="1"/>
    </svg>
  </div>`;
}
function refresh(){
  const target=document.getElementById('greeting');
  if(target&&target.textContent!==greeting())target.textContent=greeting();
}
window.addEventListener('focus',refresh);
window.addEventListener('storage',refresh);
document.addEventListener('visibilitychange',refresh);
setInterval(refresh,60000);
export function wallSwitch(all){
  return `<div class="wall-switch" role="group" aria-label="Видимость стен">
    <button type="button" data-action="walls-clear" aria-pressed="${!all}">Прозрачные ближние</button>
    <button type="button" data-action="walls-solid" aria-pressed="${all}">Все стены</button>
  </div>`;
}
