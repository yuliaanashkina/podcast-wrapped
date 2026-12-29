{
 const root=document.documentElement
 const toggle=document.querySelector('#toggleMenu')
 const grip=document.querySelector('#resizeMenu')
 const mobile=matchMedia('(max-width:850px)')
 const storageKey='wrapped.menu.v1'
 let saved={}
 try{saved=JSON.parse(localStorage.getItem(storageKey))||{}}catch{}
 let width=Math.min(312,Math.max(176,Number(saved.width)||216))
 let folded=!!saved.folded, compact=!!saved.compact
 function apply(){
  const collapsed=mobile.matches?compact:folded
  root.classList.toggle('compactMenu',collapsed)
  root.style.setProperty('--rail',(folded?68:width)+'px')
  grip.setAttribute('aria-valuenow',folded?68:width)
  toggle.title=collapsed?'Expand menu':'Collapse menu'
  toggle.setAttribute('aria-label',toggle.title)
  toggle.setAttribute('aria-expanded',String(!collapsed))
 }
 function save(){
  try{localStorage.setItem(storageKey,JSON.stringify({width,folded,compact}))}catch{}
 }
 function resize(value){
  folded=value<140
  if(!folded)width=Math.min(312,Math.max(176,Math.round(value)))
  apply()
 }
 toggle.onclick=()=>{
  if(mobile.matches)compact=!compact
  else folded=!folded
  apply()
  save()
 }
 grip.onpointerdown=e=>{
  if(e.button!==0)return
  grip.setPointerCapture(e.pointerId)
 }
 grip.onpointermove=e=>{
  if(grip.hasPointerCapture(e.pointerId))resize(e.clientX-12)
 }
 grip.onlostpointercapture=save
 grip.ondblclick=()=>{resize(216);save()}
 grip.onkeydown=e=>{
  const steps={ArrowLeft:width<=176||folded?68:width-16,ArrowRight:folded?176:width+16,Home:68,End:312,Enter:216}
  if(!Object.hasOwn(steps,e.key))return
  e.preventDefault()
  resize(steps[e.key])
  save()
 }
 mobile.addEventListener('change',apply)
 apply()
}
