const menu=document.querySelector('.menu'),nav=document.querySelector('nav');
const productMenu=document.querySelector('.product-menu'),productToggle=document.querySelector('.products-toggle'),productDropdown=document.querySelector('.products-dropdown');
function setProducts(open){productToggle.setAttribute('aria-expanded',String(open));productDropdown.hidden=!open;}
productToggle.addEventListener('click',()=>setProducts(productToggle.getAttribute('aria-expanded')!=='true'));
productMenu.addEventListener('focusout',e=>{if(!productMenu.contains(e.relatedTarget))setProducts(false)});
document.addEventListener('click',e=>{if(!productMenu.contains(e.target))setProducts(false)});
productMenu.addEventListener('keydown',e=>{if(e.key==='Escape'){setProducts(false);productToggle.focus()}if(e.key==='ArrowDown'&&e.target===productToggle){e.preventDefault();setProducts(true);productDropdown.querySelector('a')?.focus()}});
menu.addEventListener('click',()=>{const open=nav.classList.toggle('open');menu.setAttribute('aria-expanded',String(open));menu.setAttribute('aria-label',open?'Close navigation':'Open navigation');if(!open)setProducts(false)});
nav.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>{nav.classList.remove('open');menu.setAttribute('aria-expanded','false');setProducts(false)}));
document.querySelector('#year').textContent=new Date().getFullYear();
const logo=document.querySelector('#logo');logo.addEventListener('error',()=>{logo.style.display='none';document.querySelector('.brand-fallback').style.display='block'});
const enquiry=document.querySelector('#enquiry');
if(enquiry){
 const params=new URLSearchParams(location.search),productSelect=enquiry.querySelector('select[name="product"]');
 const selected=Array.from(productSelect.options).find(o=>o.value===params.get('product')||o.dataset.key===params.get('product'));if(selected)productSelect.value=selected.value;
 const grade=params.get('grade')||'',industry=params.get('industry')||'';
 enquiry.elements.grade_code.value=grade.slice(0,100);if(Array.from(enquiry.elements.industry.options).some(o=>o.value===industry))enquiry.elements.industry.value=industry;
 let sourcePage=location.pathname;const source=params.get('from')||document.referrer;try{if(source){const url=new URL(source,location.origin);if(url.origin===location.origin&&!url.pathname.startsWith('/admin'))sourcePage=url.pathname+url.hash;}}catch{}
 let submissionId=crypto.randomUUID();const status=document.querySelector('#form-status');
 enquiry.addEventListener('submit',async e=>{e.preventDefault();const button=enquiry.querySelector('[type="submit"]');if(button.disabled)return;button.disabled=true;button.textContent='Submitting…';status.textContent='Sending your enquiry…';status.classList.remove('success');
 const data=new FormData(enquiry);try{const response=await fetch('/api/enquiries',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({submission_id:submissionId,name:data.get('name'),company:data.get('company'),email:data.get('email'),product_id:data.get('product')||'',grade_code:data.get('grade_code')||'',industry:data.get('industry')||'',message:data.get('requirement'),source_page:sourcePage,website:data.get('website')||''})});const result=await response.json();if(!response.ok)throw Error(result.error||'Your enquiry could not be submitted. Please try again.');status.classList.add('success');status.textContent='Thank you. Your enquiry has been received. Reference: '+result.reference+'.';enquiry.reset();submissionId=crypto.randomUUID();}catch(error){status.textContent=error.message==='Failed to fetch'?'We could not confirm your submission. Please check your connection and try again.':error.message;}finally{button.disabled=false;button.textContent='Submit enquiry';}});
}
const gradeSearch=document.querySelector('#grade-search'),gradeFamily=document.querySelector('#grade-family');
if(gradeSearch){const rows=Array.from(document.querySelectorAll('.grade-table tbody tr'));function filterGrades(){const term=gradeSearch.value.trim().toLowerCase(),family=gradeFamily.value;let shown=0;rows.forEach(row=>{const visible=(!term||Array.from(row.cells).slice(0,3).map(c=>c.textContent).join(' ').toLowerCase().includes(term))&&(!family||row.cells[1].textContent===family);row.hidden=!visible;if(visible)shown++});document.querySelector('.grade-count').textContent=`Showing ${shown} of ${rows.length} grades`;document.querySelector('.grade-empty').hidden=shown!==0;}gradeSearch.addEventListener('input',filterGrades);gradeFamily.addEventListener('change',filterGrades);document.querySelector('.grade-reset').addEventListener('click',()=>{gradeSearch.value='';gradeFamily.value='';filterGrades();gradeSearch.focus()});}
