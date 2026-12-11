#!/usr/bin/env python3
"""Reproducible source inventory; does not claim computed-style or browser coverage."""
from pathlib import Path
from html.parser import HTMLParser
import collections,json,re,struct
root=Path(__file__).resolve().parents[1];source=root/'source-current';public=source/'public'
class HTML(HTMLParser):
 def __init__(self):super().__init__();self.css=[];self.js=[];self.inline=0;self.style_blocks=0;self.images=[];self.refs=[]
 def handle_starttag(self,tag,attrs):
  a=dict(attrs)
  if 'style' in a:self.inline+=1
  if tag=='style':self.style_blocks+=1
  if tag=='link' and a.get('rel')=='stylesheet':self.css.append(a.get('href'))
  if tag=='script' and a.get('src'):self.js.append(a['src'])
  if tag=='img':self.images.append({'src':a.get('src'),'alt':a.get('alt'),'loading':a.get('loading'),'width':a.get('width'),'height':a.get('height')})
  for k in ['href','src']:
   if a.get(k):self.refs.append(a[k])
def rules(css,scope='base'):
 css=re.sub(r'/\*[\s\S]*?\*/','',css);css=re.sub(r'@import\s+url\([^)]*\)[^;]*;','',css)
 result=[];start=0;at=0;quote=None;escaped=False
 while at<len(css):
  ch=css[at]
  if quote:
   if escaped:escaped=False
   elif ch=='\\':escaped=True
   elif ch==quote:quote=None
  elif ch in ['"',"'"]:quote=ch
  elif ch=='{':
   header=css[start:at].strip();inside=at+1;depth=1;pos=inside;q=None;esc=False
   while pos<len(css) and depth:
    c=css[pos]
    if q:
     if esc:esc=False
     elif c=='\\':esc=True
     elif c==q:q=None
    elif c in ['"',"'"]:q=c
    elif c=='{':depth+=1
    elif c=='}':depth-=1
    pos+=1
   body=css[inside:pos-1]
   if header.startswith('@'):result.extend(rules(body,scope+' / '+header))
   else:result.append({'selector':header,'scope':scope,'declarations':body.strip()})
   start=pos;at=pos-1
  at+=1
 return result
pages={}
for file in sorted(public.rglob('*.html')):
 parsed=HTML();parsed.feed(file.read_text());pages[str(file.relative_to(public))]={'css':parsed.css,'js':parsed.js,'inline_style_attributes':parsed.inline,'style_blocks':parsed.style_blocks,'images':parsed.images}
styles={};flat=[]
for file in sorted(public.rglob('*.css')):
 text=file.read_text();name=str(file.relative_to(public));items=rules(text)
 repeated=[{'scope':scope,'selector':selector,'count':n} for (scope,selector),n in collections.Counter((r['scope'],r['selector']) for r in items).items() if n>1]
 styles[name]={'bytes':file.stat().st_size,'rule_blocks':len(items),'media_queries':dict(collections.Counter(re.findall(r'@media\s*([^\{]+)',text))),'repeated_selector_contexts':repeated,'colors':dict(collections.Counter(c.lower() for c in re.findall(r'#[0-9a-fA-F]{3,8}\b',text))),'font_sizes':dict(collections.Counter(re.findall(r'font-size\s*:\s*([^;}]+)',text))),'important_count':len(re.findall(r'!important',text))}
 for row in items:flat.append({'file':name,**row})
selectors=collections.defaultdict(set)
for r in flat:selectors[r['selector']].add(r['file'])
shared=[{'selector':s,'files':sorted(f)} for s,f in selectors.items() if len(f)>1]
assets=[]
for p in sorted((public/'assets').rglob('*')):
 if p.is_file():
  row={'file':str(p.relative_to(public)),'bytes':p.stat().st_size}
  if p.read_bytes()[:8]==b'\x89PNG\r\n\x1a\n':row['dimensions']=list(struct.unpack('>II',p.read_bytes()[16:24]))
  else:row['format_note']='Extension is PNG but file signature is not PNG; verify file type and response MIME.'
  assets.append(row)
result={'pages':pages,'stylesheets':styles,'public_javascript':[str(p.relative_to(public)) for p in sorted(public.rglob('*.js'))],'cross_stylesheet_shared_selectors':shared,'assets':assets,'limitations':['Source inventory only, not a full browser or computed-style audit.','Repeated media queries/selectors can be intentional; no unused-code conclusion is inferred from repetition.']}
(root/'docs/source-audit-inventory.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'html':len(pages),'css':len(styles),'public_js':len(result['public_javascript']),'style_attributes':sum(p['inline_style_attributes'] for p in pages.values()),'style_blocks':sum(p['style_blocks'] for p in pages.values()),'shared_selectors':len(shared),'repeated':{k:v['repeated_selector_contexts'] for k,v in styles.items()},'assets':assets},indent=2))
