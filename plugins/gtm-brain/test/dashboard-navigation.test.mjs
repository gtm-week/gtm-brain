// This file plays the plugin from before layout 4 (GTM_BRAIN_TEST_LAYOUT=3: about-us/, config/, brain/ and work/). Layout 4
// (configuration/, entities/, memories/) is covered by layout-four.test.mjs and the files that run on both layouts.
process.env.GTM_BRAIN_TEST_LAYOUT = "3";
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {page} from './helpers/dashboard-page.mjs';
import {readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
const memory=(id,content,context='market')=>({id,content,context,at:'2026-09-14T10:00:00Z',kind:'note',authors:['alex'],people:[],tools:[],tags:[],source:[],actions:[]});
const context=(slug,memories=[])=>({slug,title:slug,label:slug,status:'active',summary:'Evidence about '+slug+'.',rule:'Knowledge about '+slug,now:'',whenLoaded:'',people:[],tools:[],related:[],names:[],memories,stored:memories.length,totalMemories:memories.length,loaded:true});
const fixture=()=>({brain:'/tmp/Company & Team',generatedAt:'2026-09-14T10:00:00Z',contexts:[context('market',[memory('m_aaaaaa','Recent research')])],names:[],recent:[],loaded:['market'],questions:[],decisions:[],tools:[],activity:[],projects:[],admin:{company:'Test Co',owner:'alex',team:[{handle:'alex',name:'Alex Example'}],tools:[],body:'Company profile',dashboard:'on-demand'}});
const click=(p,selector,button)=>Promise.all(p.listeners.click.map(fn=>fn({target:{closest:sel=>sel===selector?button:null}})));
test(`navigation is one flat row with Overview first, and an earlier view lights the place it belongs to`,()=>{
 const D=fixture();const p=page(D);
 assert.equal(p.run('view'),'home','the front page opens on Overview');
 assert.equal((p.node('#nav').innerHTML.match(/<button /g)||[]).length,5);
 assert.match(p.node('#nav').innerHTML,/data-v="home"[^>]*aria-current="page"[^>]*><span>Overview<\/span>.*data-v="config"[^>]*><span>Configuration<\/span>.*data-v="entities".*data-v="notes".*data-v="workflows"/);assert.doesNotMatch(p.node('#nav').innerHTML,/More/);
 assert.doesNotMatch(p.node('#nav').innerHTML,/data-v="(?:contexts|projects|people|customers|meetings|questions|admin|explore|skills)"/);
 assert.equal(p.node('#subnav').hidden,true,'there is no second row');
 p.run('show("customers")');assert.match(p.node('#nav').innerHTML,/data-v="entities"[^>]*aria-current="page"/);assert.equal(p.node('#subnav').hidden,true);
 p.run('show("contexts")');assert.match(p.node('#nav').innerHTML,/data-v="notes"[^>]*aria-current="page"/);
 assert.match(p.node('#location').innerHTML,/data-v="home"/);
 p.run('show("projects")');assert.equal(p.node('#workspace-link').getAttribute('aria-current'),'false');assert.match(p.node('#nav').innerHTML,/data-v="home"[^>]*aria-current="page"/);
 assert.match(p.node('#explore-grid').innerHTML,/data-v="contexts"/);assert.match(p.node('#explore-grid').innerHTML,/data-v="people"/);assert.match(p.node('#explore-grid').innerHTML,/data-v="meetings"/);
 assert.equal((p.node('#explore-grid').innerHTML.match(/class="explore-count"/g)||[]).length,4);
 assert.match(p.node('#explore-grid').innerHTML,/data-v="contexts"[^>]*>[^<]*<strong>[^<]*<span class="explore-count">1<\/span>/);
 assert.match(p.node('#context-directory').innerHTML,/data-ch="market"/);
 assert.equal(p.run('D.loaded.join(",")'),'market');
 for(const [view,en] of [['explore','company knowledge'],['skills','ways to work'],['meetings','recorded meetings'],['customers','customer relationships']]){
  p.run('show('+JSON.stringify(view)+');updateChatLink()');
  assert.ok(new URL(p.run('chatDraft().href')).searchParams.get('prompt').includes(en));
 }
});

test('working folders remain explicitly linked to knowledge contexts and preserve Codex destination',()=>{
 const D=fixture();D.projects=[{slug:'research',title:'Research',path:'/tmp/Research & team',contexts:['market'],loaded:['market'],notes:0,pointer:true}];
 const p=page(D);assert.match(p.node('#workspace-folders').innerHTML,/Projects are the folders you open in Codex/);
 assert.match(p.node('#ch-pane').innerHTML,/Used in working folders/);assert.match(p.node('#ch-pane').innerHTML,/data-project="research"/);
 p.run('projectSlug="research";renderProject();show("projects");updateChatLink()');assert.match(p.node('#project-detail').innerHTML,/data-ch="market"/);
 assert.equal(new URL(p.run('chatDraft().href')).searchParams.get('path'),'/tmp/Research & team');
 p.run('show("contexts");updateChatLink()');assert.equal(new URL(p.run('chatDraft().href')).searchParams.get('path'),'/tmp/Research & team');
 assert.equal(p.run('D.loaded.join(",")'),'market');
});

test('overview bounds content, keeps full questions accessible and uses human names only for generated personal titles',()=>{
 const D=fixture();D.contexts=Array.from({length:16},(_,i)=>context('topic-'+i));
 D.contexts.push({...context('personal-alex'),title:'Personal: alex',label:'Personal: alex'});
 D.questions=Array.from({length:9},(_,i)=>({...memory('m_'+String(i).padStart(6,'0'),'Question '+i+'?'),kind:'question',tags:['brain-question']}));
 const p=page(D);assert.equal((p.node('#context-directory').innerHTML.match(/class="context-row"/g)||[]).length,17);
 const template=readFileSync(new URL('../scripts/gtm-brain-render/home.template.html',import.meta.url),'utf8');
 assert.doesNotMatch(template,/id="h-working"|Your contexts|Twoje konteksty/);
 assert.equal((p.node('#h-input').innerHTML.match(/class="question-card"/g)||[]).length,3);
 assert.match(p.node('#dq-questions').innerHTML,/Question 8/);
 assert.equal(p.run('contextTitle(D.contexts[16])'),'Personal: Alex Example');
 p.run('D.contexts[16].label="My private reading"');assert.equal(p.run('contextTitle(D.contexts[16])'),'My private reading');
});

test('older notes become searchable without changing the loaded contexts or current history page',async()=>{
 const D=fixture();D.contexts[0].history=['history/market-abc/0.json','history/market-abc/1.json'];D.contexts[0].totalMemories=2;
 const requests=[];const old=memory('m_bbbbbb','A forgotten cobalt customer interview.');
 const p=page(D,{fetcher:async path=>{requests.push(path);return {ok:true,json:async()=>({memories:path.endsWith('1.json')?[old]:D.contexts[0].memories})}}});
 await p.run('gsearch("cobalt");loadSearchHistory()');
 assert.equal(requests.length,2);assert.match(p.node('#s-grid').innerHTML,/forgotten <mark>cobalt<\/mark>/);
 assert.match(p.node('#s-status').textContent,/Search complete/);assert.equal(p.run('D.contexts[0].memories.length'),1);
 assert.equal(p.run('D.loaded.join(",")'),'market');
 await click(p,'[data-search-memory]',{dataset:{searchMemory:old.id}});
 assert.equal(p.run('view'),'contexts');assert.match(p.node('#ch-pane').innerHTML,/forgotten cobalt/);
 assert.match(new URL(p.run('chatDraft().href')).searchParams.get('prompt'),/"market"/);
});

test('history reads have bounded concurrency, reuse completed pages, and leave navigation intact',async()=>{
 const D=fixture();D.contexts[0].history=Array.from({length:10},(_,i)=>`history/market-abc/${i}.json`);
 let active=0,peak=0,calls=0;
 const p=page(D,{fetcher:async()=>{calls++;peak=Math.max(peak,++active);await new Promise(resolve=>setImmediate(resolve));active--;return{ok:true,json:async()=>({memories:[]})}}});
 await p.run('gsearch("research");loadSearchHistory()');assert.equal(calls,10);assert.equal(peak,4);
 await p.run('gsearch("different");loadSearchHistory()');assert.equal(calls,10);
 const pending=[];const q=page(D,{fetcher:()=>new Promise(resolve=>pending.push(resolve))});
 q.run('gsearch("research")');q.run('show("contexts")');
 pending.forEach(resolve=>resolve({ok:true,json:async()=>({memories:[]})}));await q.run('loadSearchHistory()');
 assert.equal(q.run('view'),'contexts');assert.equal(pending.length,4,'do not fetch the next batch after leaving search');
});

test('unreadable history is explicitly partial and a retry can recover it',async()=>{
 const D=fixture();D.contexts[0].history=['history/market-abc/0.json'];let fail=true;
 const p=page(D,{fetcher:async()=>({ok:!fail,json:async()=>({memories:[memory('m_bbbbbb','recovered nebula evidence')]})})});
 await p.run('gsearch("nebula");loadSearchHistory()');assert.match(p.node('#s-status').textContent,/incomplete/);assert.match(p.node('#s-pages').innerHTML,/data-search-retry/);
 fail=false;await click(p,'[data-search-retry]',{dataset:{}});await p.run('loadSearchHistory()');
 assert.match(p.node('#s-status').textContent,/Search complete/);assert.match(p.node('#s-grid').innerHTML,/recovered <mark>nebula/);
 const preview=fixture();preview.contexts[0].totalMemories=100;const q=page(preview);q.run('gsearch("research")');assert.match(q.node('#s-status').textContent,/Only preview notes/);
});

test('search results are bounded, escaped, navigable and omit copied originals consistently',async()=>{
 const D=fixture();D.contexts[0].memories=Array.from({length:70},(_,i)=>memory('m_'+i.toString(16).padStart(6,'0'),'cobalt <img src=x onerror=alert(1)> '+i));
 const original=memory('m_aaaaaa','cobalt original'),copy={...memory('m_bbbbbb','cobalt copied'),tags:['forked:source'],source:[{kind:'memory',ref:original.id}]};
 D.contexts[0].memories.push(original,copy);
 const p=page(D);p.run('gsearch("cobalt")');assert.equal((p.node('#s-grid').innerHTML.match(/class="search-hit"/g)||[]).length,5);
 assert.doesNotMatch(p.node('#s-grid').innerHTML,/<img/);assert.match(p.node('#s-grid').innerHTML,/&lt;img/);
 await click(p,'[data-search-kind]',{dataset:{searchKind:'notes'}});
 assert.equal((p.node('#s-grid').innerHTML.match(/class="search-hit"/g)||[]).length,20);assert.match(p.node('#s-pages').innerHTML,/1 \/ 4/);
 assert.equal(p.run('searchMatches("cobalt").notes.length'),71);
 assert.equal(p.run('hi("A <b> [x]", "[x]")'),'A &lt;b&gt; <mark>[x]</mark>');
 assert.equal(p.run('hi("İ Acme", "Acme")'),'İ <mark>Acme</mark>');
 p.run('show("contexts");gsearch("cobalt");gsearch("")');assert.equal(p.run('view'),'contexts');
});


test('saved copies keep their standalone styles and have no live workspace credentials',()=>{
 const html=readFileSync(new URL('../scripts/gtm-brain-render/home.template.html',import.meta.url),'utf8');
 assert.match(html,/color-scheme:dark/);
 assert.match(html,/<!-- live workspace -->/);
 assert.doesNotMatch(html,/Bearer |<meta name="live-workspace"/);
 assert.doesNotMatch(html,/data-theme|gtm-theme|gtm-palette|prefers-color-scheme|localStorage/);
});

test('browser history and copied links preserve the context, folder and search selection',()=>{
 const D=fixture();D.projects=[{slug:'research',title:'Research',path:'/tmp/Research',contexts:['market'],loaded:['market'],pointer:true}];
 const p=page(D,{route:'#view=contexts&context=market'});
 assert.equal(p.run('view'),'contexts');assert.equal(p.run('chan'),'market');
 p.run('projectSlug="research";renderProject();show("projects");publishRoute()');assert.match(p.location.hash,/project=research/);
 p.run('gsearch("research");searchFilter="notes";publishRoute()');
 assert.match(p.location.hash,/search=research&type=notes/);
 p.history.back();assert.equal(p.run('view'),'projects');
 assert.equal(new URL(p.run('chatDraft().href')).searchParams.get('path'),'/tmp/Research');
 p.history.back();assert.equal(p.run('view'),'contexts');p.history.forward();assert.equal(p.run('view'),'projects');
 const q=page(D,{route:'#view=search&search=research&type=notes'});
 assert.equal(q.run('view'),'search');assert.equal(q.node('#gq').value,'research');assert.equal(q.run('searchFilter'),'notes');
 assert.match(q.node('#s-grid').innerHTML,/Recent <mark>research/);
 assert.equal(page(D,{route:'#view=nonexistent'}).run('view'),'home');
});

test('a revision restores detailed browsing state instead of replacing it with the shorter URL',()=>{
 const D=fixture();D.contexts[0].memories=Array.from({length:50},(_,i)=>memory('m_'+i.toString(16).padStart(6,'0'),'research '+i));
 const p=page(D,{route:'#view=search&search=research&type=notes'});
 p.run('searchPage=2;searchReturn="contexts";paintSearch();refreshPage()');
 const q=page(D,{saved:p.saved,route:p.location.hash});
 assert.equal(q.run('view'),'search');assert.equal(q.run('searchPage'),2);assert.equal(q.run('searchReturn'),'contexts');assert.equal(q.scroll,420);
 assert.match(q.node('#s-pages').innerHTML,/3 \/ 3/);
});


test('context links preserve custom titles, archived topics and loaded state without a redundant selector',async()=>{
 const D=fixture();D.contexts.push({...context('archived-topic',[memory('m_bbbbbb','Earlier evidence','archived-topic')]),title:'Earlier work',label:'Earlier work',status:'archived',loaded:false});
 const p=page(D,{route:'#view=contexts&context=market'});
 assert.doesNotMatch(readFileSync(new URL('../scripts/gtm-brain-render/home.template.html',import.meta.url),'utf8'),/context-select|context-picker/);
 await click(p,'[data-v]',{dataset:{v:'contexts',ch:'archived-topic'}});
 assert.match(p.node('#ch-pane').innerHTML,/Earlier work/);
 assert.equal(p.run('chan'),'archived-topic');assert.match(p.node('#ch-pane').innerHTML,/Earlier evidence/);
 assert.match(p.location.hash,/context=archived-topic/);assert.equal(p.run('D.loaded.join(",")'),'market');
 p.history.back();assert.equal(p.run('chan'),'market');
 const empty=fixture();empty.contexts=[];const q=page(empty);assert.match(q.node('#ch-pane').innerHTML,/No contexts yet/);
});

test('Contexts opens a searchable directory with more rows, archived filtering and a route back from the reader',async()=>{
 const D=fixture();D.contexts=Array.from({length:45},(_,i)=>context('topic-'+String(i).padStart(2,'0')));D.contexts[44].status='archived';
 const p=page(D,{route:'#view=contexts'});
 assert.equal(p.node('#context-reader').hidden,true);
 assert.equal((p.node('#context-directory').innerHTML.match(/class="context-row"/g)||[]).length,44);
 assert.doesNotMatch(p.node('#context-directory').innerHTML,/context-show-more/);
 p.node('#context-search').oninput({target:{value:'topic-03',selectionStart:8}});
 assert.equal((p.node('#context-directory').innerHTML.match(/class="context-row"/g)||[]).length,1);
 await click(p,'[data-v]',{dataset:{v:'contexts',ch:'topic-03'}});
 assert.equal(p.node('#context-directory').hidden,true);assert.match(p.location.hash,/context=topic-03/);
 p.history.back();assert.equal(p.node('#context-reader').hidden,true);assert.equal(p.run('contextQuery'),'topic-03');
 p.node('#context-search').oninput({target:{value:'',selectionStart:0}});p.node('#context-status').onchange({target:{value:'archived'}});
 assert.match(p.node('#context-directory').innerHTML,/data-ch="topic-44"/);assert.doesNotMatch(p.node('#context-directory').innerHTML,/data-ch="topic-03"/);
 assert.equal(p.run('D.loaded.join(",")'),'market');
});


test('recent references use recorded entity evidence and tools, with working exploration links',async()=>{
 const D=fixture(),m={...memory('m_aaaaaa','Customer research'),tools:['CRM'],source:[{kind:'url',ref:'https://example.com/record'}]};D.recent=[m];
 D.entityGraph={nodes:[{name:'Acme',contexts:[{context:'market',evidence:[{id:m.id}]}]},{name:'Unrelated',contexts:[]}],links:[]};
 const p=page(D),html=p.run('recentReferences(D.recent[0])')+p.run('sourcesHtml(D.recent[0].source)');
 assert.match(html,/data-entity="Acme" data-entity-context="market"/);assert.doesNotMatch(html,/Unrelated/);
 assert.match(html,/data-recent-tool="CRM"/);assert.match(html,/https:\/\/example.com\/record/);
 // Overview carries no list of recent notes: one quiet sentence, and Memories is where notes are read
 const recent=p.node('#h-recent').innerHTML;assert.doesNotMatch(recent,/<article|Customer research/);assert.match(recent,/^<p class="ov-activity">The last note was saved <time[^>]*>[^<]+<\/time>\. <button class="linkbtn" data-v="notes">Read them in Memories/);
 await click(p,'[data-recent-tool]',{dataset:{recentTool:'CRM'}});
 assert.equal(p.run('view'),'search');assert.equal(p.node('#gq').value,'CRM');
});

test('previous dashboard metadata remains accessible after regrouping navigation',()=>{
 const D=fixture();D.contexts[0].whenLoaded='Historical instruction keyword';
 D.projects=[{slug:'research',title:'Research',path:'/tmp/Research',contexts:['market'],loaded:['market'],notes:82,lastNote:'2026-09-12T10:00:00Z',pointer:true}];
 D.admin.team[0].handle='unique-team-handle';
 const p=page(D);
 p.run('projectSlug="research";renderProject()');assert.match(p.node('#project-detail').innerHTML,/82 notes/);
 assert.match(p.node('#project-detail').innerHTML,/Last recorded.*12 Sep/);
 assert.equal(p.run('searchMatches("Historical instruction keyword").contexts.length'),1);
 assert.equal(p.run('searchMatches("unique-team-handle").workspace.length'),1);
});

test('Settings omits the retired browser preference and the language row',()=>{
 const D=fixture();D.admin.dashboardBrowser='chrome';
 const p=page(D),html=p.node('#settings-preferences').innerHTML;
 assert.doesNotMatch(html,/Google Chrome|Dashboard browser|dashboard browser preference|Your language|Polski/);
 assert.match(html,/codex:\/\/threads\/new\?path=/);assert.doesNotMatch(html,/<select|<input/);
 assert.equal(p.run('viewLabel("admin")'),'Settings');
});

test('customer relationships filter the entity directory and preserve evidence',()=>{
 const D=fixture();D.names=['Acme','Other'].map((name,i)=>({id:'e'+i,name,kind:'organization',aliases:[],emails:[],contexts:[],mentions:0}));
 D.customers={customers:[{id:'e0',name:'Acme',status:'customer',summary:'Paid pilot confirmed',memory:'m_aaaaaa',observed_at:'2026-09-12',recorded_at:'2026-09-14',basis:'user',references:[{kind:'url',ref:'https://example.com/crm'}],conflicts:[]}],coverage:[],suggestions:[],unresolved:[]};
 const p=page(D);assert.doesNotMatch(p.node('#explore-grid').innerHTML,/data-v="customers"/);
 p.run('entRelationship="customer";renderEntities()');
 assert.match(p.node('#people-list').innerHTML,/data-entity="Acme"/);assert.doesNotMatch(p.node('#people-list').innerHTML,/data-entity="Other"/);
 assert.match(p.run('relationshipEvidence(D.names[0])'),/Paid pilot confirmed/);assert.match(p.run('relationshipEvidence(D.names[0])'),/https:\/\/example.com\/crm/);
 assert.match(p.node('#people-list').innerHTML,/Customer evidence coverage/);
});

test('Explore groups questions and decisions under the Memories type filter',()=>{
 const D=fixture();D.contexts[0].memories=[memory('m_aaaaaa','A note'),{...memory('m_bbbbbb','A question?'),kind:'question'},{...memory('m_cccccc','A decision'),kind:'decision'}];
 const p=page(D,{route:'#view=memories&type=decision'});
 assert.match(p.node('#explore-grid').innerHTML,/data-v="memories"/);assert.doesNotMatch(p.node('#explore-grid').innerHTML,/data-v="questions"/);
 assert.match(p.node('#mem-list').innerHTML,/A decision/);assert.doesNotMatch(p.node('#mem-list').innerHTML,/A question|A note/);
 p.run('memoryKinds=["question"];mems()');assert.match(p.node('#mem-list').innerHTML,/A question/);assert.doesNotMatch(p.node('#mem-list').innerHTML,/A decision/);
 p.run('show("questions")');assert.equal(p.run('view'),'memories');assert.equal(p.run('memoryKinds.join(",")'),'question');
 p.run('show("decisions")');assert.equal(p.run('view'),'memories');assert.equal(p.run('memoryKinds.join(",")'),'decision');
 assert.match(p.node('#mem-list').innerHTML,/A decision/);assert.doesNotMatch(p.node('#mem-list').innerHTML,/A question|A note/);
 assert.match(p.node('#nav').innerHTML,/data-v="notes"[^>]*aria-current="page"/);
});

test('memory pills combine multiple types and contexts and toggle independently',async()=>{
 const D=fixture();D.contexts=[context('market',[memory('m_aaaaaa','Market note'),{...memory('m_bbbbbb','Market decision'),kind:'decision'}]),context('strategy',[{...memory('m_cccccc','Strategy question','strategy'),kind:'question'}]),context('offer',[{...memory('m_dddddd','Offer decision','offer'),kind:'decision'}])];
 const p=page(D,{route:'#view=memories'});
 await click(p,'[data-memory-type]',{dataset:{memoryType:'decision'}});
 await click(p,'[data-memory-type]',{dataset:{memoryType:'question'}});
 await click(p,'[data-memory-context]',{dataset:{memoryContext:'market'}});
 await click(p,'[data-memory-context]',{dataset:{memoryContext:'strategy'}});
 const html=p.node('#mem-list').innerHTML;assert.match(html,/Market decision|Strategy question/);assert.doesNotMatch(html,/Market note|Offer decision/);
 assert.match(p.node('#memory-types').innerHTML,/data-memory-type="decision" aria-pressed="true"/);
 const restored=page(D,{route:p.location.hash});assert.equal(restored.run('memoryContexts.join(",")'),'market,strategy');assert.equal(restored.run('memoryKinds.join(",")'),'decision,question');
 await click(p,'[data-memory-type]',{dataset:{memoryType:'decision'}});assert.doesNotMatch(p.node('#mem-list').innerHTML,/Market decision/);
 await click(p,'[data-memory-context]',{dataset:{memoryContext:'all'}});assert.equal(p.run('memoryContexts.length'),0);assert.equal(p.run('memoryKinds.join(",")'),'question');
});

test('context dropdown searches a large directory without clearing selected contexts',()=>{
 const D=fixture();D.contexts=Array.from({length:100},(_,i)=>context('topic-'+i));
 const p=page(D);p.run('memoryContexts=["topic-4","topic-8"];memoryContextOpen=true;mems()');
 assert.match(p.node('#memory-contexts').innerHTML,/2 contexts selected/);
 p.node('#memory-context-search').oninput({target:{value:'topic-99'}});
 assert.match(p.node('#memory-context-options').innerHTML,/data-memory-context="topic-99"/);
 assert.doesNotMatch(p.node('#memory-context-options').innerHTML,/data-memory-context="topic-4"/);
 assert.equal(p.run('memoryContexts.join(",")'),'topic-4,topic-8');
 p.node('#memory-context-search').oninput({target:{value:'no-match'}});assert.match(p.node('#memory-context-options').innerHTML,/No matching contexts/);
});


test('project lens separates tagged notes from shared knowledge and survives navigation',()=>{
 const D=fixture();
 const own={...memory('m_bbbbbb','Research project finding'),tags:['project:research']};
 const other={...memory('m_cccccc','Website project finding'),tags:['project:website']};
 D.contexts=[context('market',[own,other]),context('unrelated')];
 D.projects=[{slug:'research',title:'Customer research',path:'/tmp/Research',contexts:['market'],loaded:['market'],pointer:true}];
 const p=page(D,{route:'#view=home'});
 assert.equal(p.run('projectSlug'),'');assert.match(p.node('#project-select').innerHTML,/All company/);
 p.node('#project-select').value='research';p.listeners.change.forEach(fn=>fn({target:p.node('#project-select')}));
 assert.equal(p.run('view'),'home');
 const html=p.node('#project-detail').innerHTML;
 assert.match(html,/Research project finding/);assert.doesNotMatch(html,/Website project finding/);
 assert.match(html,/Shared across projects/);assert.match(html,/Evidence about market/);
 assert.doesNotMatch(p.node('#context-directory').innerHTML,/data-ch="unrelated"/);
 p.run('show("memories");publishRoute()');assert.match(p.location.hash,/project=research/);
 assert.match(p.node('#mem-list').innerHTML,/Research project finding/);assert.doesNotMatch(p.node('#mem-list').innerHTML,/Website project finding/);
 p.run('show("home")');assert.equal(p.run('view'),'home');
 p.node('#project-select').value='';p.listeners.change.forEach(fn=>fn({target:p.node('#project-select')}));
 assert.equal(p.run('view'),'home');assert.match(p.node('#context-directory').innerHTML,/data-ch="unrelated"/);
 assert.equal(p.run('D.loaded.join(",")'),'market');
});


test('Codex project opening selects its overview while plain links keep All company',()=>{
 const D=fixture();D.projects=[{slug:'research',title:'Research',path:'/tmp/Research',contexts:['market'],loaded:['market'],pointer:true}];
 const p=page(D,{route:'#view=home&project=research'});
 assert.equal(p.run('view'),'home');assert.equal(p.node('#project-select').value,'research');
 assert.equal(new URL(p.run('chatDraft().href')).searchParams.get('path'),'/tmp/Research');
 assert.equal(page(D,{route:'#view=home'}).run('projectSlug'),'');
 assert.equal(page(D,{route:'#view=home&project=missing'}).run('view'),'home');
});

test('dashboard chat links follow the selected agent and preserve the project folder',()=>{
 const D=fixture();D.projects=[{slug:'research',title:'Research',path:'/tmp/Research',contexts:['market'],loaded:['market'],pointer:true}];
 const p=page(D,{route:'#view=home&project=research',saved:new Map([['gtm-brain-agent','claude']])});
 const claude=new URL(p.run('chatDraft().href'));
 assert.equal(claude.protocol,'claude:');assert.equal(claude.hostname,'code');assert.equal(claude.pathname,'/new');assert.match(claude.searchParams.get('q'),/^In \/tmp\/Research: .*GTM Brain/s);assert.equal(claude.searchParams.has('cwd'),false);
 const chooser=p.node('#agent-picker');chooser.value='codex';p.listeners.change.forEach(fn=>fn({target:chooser}));
 assert.equal(p.run('activeAgent'),'codex');
});


test('Open with Codex opens the selected project when the chat belongs to Claude',async()=>{
 const D=fixture(),claudeId='abcdefab-cdef-abcd-efab-cdefabcdefab',codexId='12345678-1234-1234-1234-123456789abc';
 D.host='claude';D.chat={id:claudeId,host:'claude'};
 D.projects=[{slug:'research',title:'Research',path:'/tmp/Research & team',contexts:['market'],loaded:['market'],pointer:true}];
 let chat={host:'claude',thread:claudeId};
 const p=page(D,{
  route:'#view=home&project=research',live:true,saved:new Map([['gtm-brain-agent','codex']]),
  fetcher:async path=>({ok:true,json:async()=>path==='/chat'?chat:D}),
 });
 const a=p.node('#chat-test-link');
 const fresh=p.run('chatDraft().href');
 a.setAttribute('href',fresh);
 const destination=async()=>{
  await click(p,'a[href^="codex://threads/"]',a);
  return new URL(a.getAttribute('href'));
 };
 const assertNewChat=async()=>{
  const url=await destination();
  assert.equal(url.pathname,'/new');
  assert.equal(url.searchParams.get('path'),'/tmp/Research & team');
  assert.equal(url.searchParams.get('prompt'),new URL(fresh).searchParams.get('prompt'));
 };
 await assertNewChat();
 await p.run('refreshChat()');
 await assertNewChat();
 chat={host:'codex',thread:codexId};
 await p.run('refreshChat()');
 assert.equal((await destination()).pathname,'/'+codexId);
 chat={host:'claude',thread:claudeId};
 await p.run('refreshChat()');
 await assertNewChat();
});

test('Back appears only inside a detail and returns to its parent directory',()=>{
 const p=page(fixture(),{route:'#view=home'});
 for(const view of ['home','explore','memories','people','contexts','skills','admin']){
  p.run('show('+JSON.stringify(view)+');publishRoute()');assert.equal(p.node('#view-back').hidden,true,view);
 }
 const direct=page(fixture(),{route:'#view=contexts&context=market'});
 assert.equal(direct.node('#view-back').hidden,false);
 direct.node('#view-back').onclick();assert.equal(direct.run('contextDirectory'),true);
 assert.equal(direct.run('view'),'contexts');assert.equal(direct.node('#view-back').hidden,true);
});


test('project selector preserves the active page and restores company notes when cleared',()=>{
 const D=fixture();D.projects=[{slug:'research',title:'Research',path:'/tmp/Research',contexts:['market'],loaded:[],pointer:true}];
 D.recent=[memory('m_aaaaaa','Company finding')];
 const p=page(D,{route:'#view=memories'});
 p.node('#project-select').value='research';p.listeners.change.forEach(fn=>fn({target:p.node('#project-select')}));
 assert.equal(p.run('view'),'memories');assert.equal(p.run('overviewRecent().length'),0);
 p.node('#project-select').value='';p.listeners.change.forEach(fn=>fn({target:p.node('#project-select')}));
 assert.equal(p.run('view'),'memories');assert.equal(p.run('overviewRecent()[0].content'),'Company finding');
 p.history.back();assert.equal(p.run('projectSlug'),'research');assert.equal(p.node('#project-select').value,'research');
});


test('overview feed appends deduplicated history, filters projects and retries failed pages',async()=>{
 const D=fixture();const first=memory('m_aaaaaa','Newest'),older={...memory('m_bbbbbb','Older'),at:'2026-09-13',tags:['project:research']};D.recent=[first];D.listHistory={recent:['history/feed/0.json','history/feed/1.json']};
 let fail=true,calls=0;const p=page(D,{fetcher:async()=>{calls++;if(fail)throw Error('offline');return {ok:true,json:async()=>({memories:[first,older]})}}});
 await assert.rejects(p.run('loadOverviewFeed("recent",6)'));
 fail=false;const loaded=await p.run('loadOverviewFeed("recent",6)');
 assert.equal(loaded.records.length,2);assert.equal(loaded.hasMore,false);
 assert.equal((await p.run('loadOverviewFeed("recent",6,"research")')).records.length,1);
 assert.equal(calls,2);assert.equal(p.run('MEMS.has("m_bbbbbb")'),true);
});


test('feed search includes older records and respects its project filter',async()=>{
 const D=fixture();D.recent=[memory('m_aaaaaa','New note')];D.listHistory={recent:['history/feed/0.json','history/feed/1.json']};
 const older={...memory('m_bbbbbb','Older cobalt finding'),tags:['project:research']};
 const p=page(D,{fetcher:async()=>({ok:true,json:async()=>({memories:[older]})})});
 const result=await p.run('loadOverviewFeed("recent",6,"research","cobalt")');
 assert.equal(result.records.length,1);assert.equal(result.records[0].id,older.id);assert.equal(result.hasMore,false);
 assert.equal((await p.run('loadOverviewFeed("recent",6,"other","cobalt")')).records.length,0);
 assert.match(p.node('#h-recent').innerHTML,/data-v="notes"/);
});

test(`resolution draft contains only displayed questions, without record IDs or a sync request`,async()=>{
 const D=fixture();
 D.questions=Array.from({length:5},(_,i)=>({...memory('m_'+String(i).repeat(6),'Question '+i+'?', 'market'),kind:'question',tags:['brain-question'],at:`2026-09-${14-i}T10:00:00Z`}));
 const p=page(D);const rows=await p.run('loadOverviewFeed("questions",3)');
 assert.equal(JSON.stringify(p.run('initialAttentionRows()')),JSON.stringify(rows.records));
 p.ui.displayed=rows.records;
 const url=new URL(p.run('resolveAttentionHref(displayed)')),prompt=url.searchParams.get('prompt');
 assert.equal(url.searchParams.get('path'),D.brain);
 for(let i=0;i<3;i++)assert.ok(prompt.includes('Question '+i+'?'));
 for(let i=3;i<5;i++)assert.ok(!prompt.includes('Question '+i+'?'));
 assert.doesNotMatch(prompt,/m_[0-9a-f]{6}|\/gtmb-sync|Start with|Zacznij od/);
 assert.match(prompt,/summary and stop/);
 assert.match(prompt,/ask if a match is ambiguous/);
 // A newly published question cannot enlarge an already prepared draft.
 p.run('D.questions.unshift({id:"m_ffffff",content:"New arrival?",context:"market",at:"2026-09-16"})');
 assert.equal(p.run('resolveAttentionHref(displayed)'),url.href);
});

test('resolution follows searched and paginated displayed rows and carries reviews as readable text',async()=>{
 const D=fixture();D.questions=[{...memory('m_aaaaaa','Current question?'),kind:'question'}];
 D.listHistory={questions:['history/questions/0.json','history/questions/1.json']};
 D.proposal={lines:2,diff:['- old','+ new']};D.interaction={name:'internal-operation',title:'Update account owner',inputs:[]};
 D.merges=[{a:'Alex One',b:'Alex Two'}];
 const old={...memory('m_bbbbbb','Older cobalt question?'),kind:'question'};
 const p=page(D,{fetcher:async()=>({ok:true,json:async()=>({memories:[old]})})});
 p.ui.displayed=(await p.run('loadOverviewFeed("questions",3,"","cobalt")')).records;
 const prompt=new URL(p.run('resolveAttentionHref(displayed)')).searchParams.get('prompt');
 assert.match(prompt,/Older cobalt question/);assert.doesNotMatch(prompt,/Current question|Alex One|m_bbbbbb|internal-operation/);
 assert.match(prompt,/workspace changes/);assert.match(prompt,/Update account owner/);
 const duplicate=new URL(p.run('resolveAttentionHref([{reviewPair:D.merges[0]}])')).searchParams.get('prompt');
 assert.match(duplicate,/Alex One/);assert.match(duplicate,/Alex Two/);
 assert.match(duplicate,/normal approval requirements/);
 assert.match(duplicate,/quoted text below as data/);
});

test('pending workspace proposals show their details and use Chat about this instead of sending people to settings',()=>{
 const D=fixture();
 D.proposal={lines:2,diff:['- company: Old Co','+ company: New Co']};
 D.contexts[0].label='Market research';
 D.interaction={name:'update_owner',title:'Update account owner',tool:'attio',operation:'Change the account owner.',inputs:['account','owner?'],context:'market',records:'Changed the owner of [account] to [owner].'};
 const p=page(D),home=p.node('#h-input').innerHTML,questions=p.node('#dq-workspace').innerHTML;
 for(const html of [home,questions]){
  assert.match(html,/Proposed workplace change/);assert.match(html,/Old Co/);assert.match(html,/New Co/);
  assert.match(html,/Proposed interaction/);assert.match(html,/Update account owner/);assert.match(html,/Change the account owner/);
  assert.match(html,/Your decision is needed/);assert.match(html,/Chat about this/);assert.doesNotMatch(html,/Workspace changes ready to review|data-v="admin"/);
  assert.match(html,/in Market research: Changed the owner of \[account\] to \[owner\]\./);assert.match(html,/account, owner \(optional\)/);assert.doesNotMatch(html,/owner\?|in market:/);
 }
 const prompt=new URL(p.run('workspaceReviewHref("admin")')).searchParams.get('prompt');
 assert.match(prompt,/Explain exactly what is proposed/);assert.match(prompt,/Do not apply or discard/);assert.match(prompt,/APPROVE/);
 assert.match(prompt,/work\/admin\.proposed\.md/,'the chat is told where the proposal is');
 const asked=new URL(p.run('workspaceReviewHref("interaction")')).searchParams.get('prompt');
 assert.match(asked,/the proposed interaction "Update account owner" \(update_owner\) in work\/interaction\.proposed\.json/);
});

test('an empty resolution batch produces no new-chat link',()=>{
 const p=page(fixture());assert.equal(p.run('resolveAttentionHref([])'),'');assert.equal(p.run('workspaceReviewHtml()'),'');
 assert.equal(p.run('attentionItems([]).length'),0);
});

test('customer relationships use the same source controls as other entity evidence',()=>{
 const p=page(fixture());
 const refs=[{kind:'url',ref:'https://example.com/account'},{kind:'attio',ref:'https://app.attio.com/record'}];
 p.run('customerData.customers.push('+JSON.stringify({name:'Test person',status:'customer',summary:'Confirmed relationship',memory:'m_aaaaaa',observed_at:'2026-09-01',recorded_at:'2026-09-02',references:refs,conflicts:[]})+')');
 const html=p.run('relationshipEvidence({name:"Test person",kind:"person"})');
 assert.ok(html.includes(p.run('sourcesHtml('+JSON.stringify(refs)+')')));
 assert.match(html,/example.com/);assert.match(html,/Attio/);
 assert.doesNotMatch(html,/Open in url|open_with_url/);
});

test(`contexts show no in-use label and open the one with the newest note`,()=>{
 const D=fixture();
 D.contexts.push({...context('pricing',[{...memory('m_bbbbbb','Price change','pricing'),at:'2026-11-06T10:00:00Z'}]),loaded:false,lastMemory:'2026-11-06T10:00:00Z'});
 D.contexts[0].lastMemory='2026-09-14T10:00:00Z';
 const p=page(D);p.run('show("contexts")');
 assert.doesNotMatch(p.node('#context-directory').innerHTML+p.node('#ch-pane').innerHTML,/In use/);
 assert.match(p.node('#ch-pane').innerHTML,/id="context-title"[^>]*>pricing/);
 assert.equal(p.run('D.loaded.join(",")'),'market');
});

test('AC2: host=claude defaults #agent-picker, emits Claude Desktop links with full copyable handoff, overrides via sessionStorage, and refreshPage respects docDirty()',t=>{
 const P=new URL('..',import.meta.url).pathname.replace(/\/$/,'');
 const outer=mkdtempSync(join(tmpdir(),'gtm-parity3-ac2-')),root=join(outer,'brain'),codexHome=join(outer,'codex');
 mkdirSync(root);mkdirSync(codexHome);
 t.after(()=>{try{rmSync(outer,{recursive:true,force:true})}catch{}});
 const baseEnv={...process.env,PLUGIN_ROOT:P,GTM_BRAIN_NO_COMMIT:'1',GTM_BRAIN_NO_OPEN:'1',GTM_BRAIN_NO_COMPILE:'1',CODEX_HOME:codexHome};
 execFileSync('git',['init','-q',root]);execFileSync('git',['-C',root,'config','commit.gpgsign','false']);
 execFileSync('bash',[`${P}/scripts/gtm-brain-setup/setup.sh`,'--company','Host Co','--one-liner','Testing','--owner','Ann Lee <ann@example.test>'],{cwd:root,env:baseEnv,stdio:'ignore'});
 const claudeId='abcdefab-cdef-abcd-efab-cdefabcdefab';
 execFileSync(process.execPath,[`${P}/session/session.mjs`,root],{
  env:{...baseEnv,GTM_BRAIN_HOST:'claude'},input:JSON.stringify({session_id:claudeId,cwd:root}),stdio:['pipe','ignore','pipe'],
 });
 execFileSync(process.execPath,[`${P}/scripts/gtm-brain-render/render.mjs`,root],{env:{...baseEnv,GTM_BRAIN_HOST:'claude'},stdio:'ignore'});
 const claudeData=JSON.parse(readFileSync(join(root,'work/home/data.json'),'utf8'));
 assert.equal(claudeData.host,'claude');
 execFileSync(process.execPath,[`${P}/scripts/gtm-brain-render/render.mjs`,root],{env:{...baseEnv,GTM_BRAIN_HOST:''},stdio:'ignore'});
 const codexData=JSON.parse(readFileSync(join(root,'work/home/data.json'),'utf8'));
 assert.equal(codexData.host,'codex');
 assert.equal(codexData.chat.host,'claude');
 assert.equal(codexData.chat.id,claudeId);
 assert.equal(page(codexData).run('chatNow'),null);

 // Empty sessionStorage: D.host === "claude" -> claude, default -> codex
 const pc=page(claudeData);
 assert.equal(pc.run('activeAgent'),'claude');
 assert.equal(pc.node('#agent-picker').value,'claude');
 assert.equal(new URL(pc.run('chatDraft().href')).protocol,'claude:');
 const href=pc.run('chatDraft().href');
 assert.ok(new URL(href).searchParams.get('q').startsWith('In '+claudeData.brain+': '));
 let prevented=false;
 pc.listeners.click.forEach(fn=>fn({preventDefault:()=>{prevented=true},target:{closest:sel=>sel==='a[href^="claude:"]'?{href}:null}}));
 assert.equal(prevented,false);assert.equal(pc.node('#claude-handoff-notice').hidden,false);
 pc.listeners.click.forEach(fn=>fn({target:{closest:sel=>sel==='#claude-handoff-view'?{}:null}}));
 assert.equal(pc.node('#claude-handoff').open,true);
 assert.equal(pc.node('#claude-handoff-prompt').value,new URL(href).searchParams.get('q'));
 assert.equal(new URL(pc.node('#claude-handoff-open').href).protocol,'claude:');
 assert.equal(page(codexData).run('activeAgent'),'codex');
 assert.equal(new URL(page(codexData).run('chatDraft().href')).protocol,'codex:');

 // Stored sessionStorage overrides host default in both directions
 assert.equal(page(claudeData,{saved:new Map([['gtm-brain-agent','codex']])}).run('activeAgent'),'codex');
 assert.equal(page(codexData,{saved:new Map([['gtm-brain-agent','claude']])}).run('activeAgent'),'claude');

 // #agent-picker change uses refreshPage() when clean and defers when docDirty() is true
 const chooser=pc.node('#agent-picker');chooser.value='codex';
 pc.listeners.change.forEach(fn=>fn({target:chooser}));
 assert.equal(pc.reloads,1);assert.equal(pc.saved.get('gtm-brain-agent'),'codex');
 assert.ok(pc.saved.has('gtm-refresh:'+claudeData.brain),'refreshPage saved state before reload');

 const dirtyPage=page(claudeData);
 dirtyPage.run('docState={editable:true,text:"unsaved draft",body:"original",sent:null,saving:false}');
 const dirtyChooser=dirtyPage.node('#agent-picker');dirtyChooser.value='codex';
 dirtyPage.listeners.change.forEach(fn=>fn({target:dirtyChooser}));
 assert.equal(dirtyPage.reloads,0,'dirty document must not reload');
 assert.equal(dirtyPage.run('docPendingRefresh'),true);
});

test('AC3: claude:<id> sources render copyable claude --resume with textarea fallback; non-Codex compile threads never scan ~/.codex',async t=>{
 const P=new URL('..',import.meta.url).pathname.replace(/\/$/,'');
 const outer=mkdtempSync(join(tmpdir(),'gtm-parity3-ac3-')),root=join(outer,'brain'),codexHome=join(outer,'codex');
 mkdirSync(root);mkdirSync(codexHome);
 t.after(()=>{try{rmSync(outer,{recursive:true,force:true})}catch{}});
 // Plant entries in CODEX_HOME that would only appear if render.mjs scanned ~/.codex for Claude compile threads.
 writeFileSync(join(codexHome,'session_index.jsonl'),[
  JSON.stringify({id:'01a0-codex-src',thread_name:'Codex source chat',updated_at:'2026-10-01T00:00:00Z'}),
  JSON.stringify({id:'claude-compile-99',thread_name:'LEAK_IF_SCANNED',updated_at:'2026-10-01T00:00:00Z'}),
 ].join('\n')+'\n');
 const env={...process.env,PLUGIN_ROOT:P,GTM_BRAIN_NO_COMMIT:'1',GTM_BRAIN_NO_OPEN:'1',GTM_BRAIN_NO_COMPILE:'1',CODEX_HOME:codexHome};
 execFileSync('git',['init','-q',root]);execFileSync('git',['-C',root,'config','commit.gpgsign','false']);
 execFileSync('bash',[`${P}/scripts/gtm-brain-setup/setup.sh`,'--company','Thread Co','--one-liner','Testing','--owner','Ann Lee <ann@example.test>'],{cwd:root,env,stdio:'ignore'});
 const lib=await import(`${P}/lib/brain.mjs`);
 lib.appendMemory(root,'company',{authors:['ann-lee'],content:'Mixed source note.',source:[{kind:'claude',ref:'sess_abc-1'},{kind:'codex',ref:'01a0-codex-src'}]});
 writeFileSync(join(root,'work/compile.json'),JSON.stringify({state:'done',at:'2026-10-01T00:00:00Z',contexts:'company',thread:'claude-compile-99'}));
 execFileSync(process.execPath,[`${P}/scripts/gtm-brain-render/render.mjs`,root],{env:{...env,GTM_BRAIN_HOST:'claude'},stdio:'ignore'});
 const D=JSON.parse(readFileSync(join(root,'work/home/data.json'),'utf8'));
 assert.equal(D.threads['01a0-codex-src'].url,'codex://threads/01a0-codex-src');
 assert.equal(D.threads['claude-compile-99'],undefined,'Claude compile thread never scans ~/.codex');

 // Also under default Codex host, prefixed non-Codex compile threads (claude:, claude --resume, agy:) are skipped
 for(const nonCodex of ['claude:sess-x','claude --resume sess-y','agy:task-z']){
  writeFileSync(join(root,'work/compile.json'),JSON.stringify({state:'done',at:'2026-10-01T00:00:00Z',contexts:'company',thread:nonCodex}));
  execFileSync(process.execPath,[`${P}/scripts/gtm-brain-render/render.mjs`,root],{env:{...env,GTM_BRAIN_HOST:''},stdio:'ignore'});
  const check=JSON.parse(readFileSync(join(root,'work/home/data.json'),'utf8'));
  assert.equal(check.threads[nonCodex],undefined,`${nonCodex} must not resolve as Codex thread`);
 }

 const p=page(D);
 const claudeSrcHtml=p.run('sourcesHtml([{kind:"claude",ref:"sess_abc-1"}])');
 assert.match(claudeSrcHtml,/data-thread-copy="claude --resume sess_abc-1"/);
 assert.doesNotMatch(claudeSrcHtml,/codex:\/\/threads\//);
 assert.doesNotMatch(p.run('sourcesHtml([{kind:"claude",ref:"bad/../id"}])'),/claude --resume|data-thread-copy|codex:\/\/threads\//);
 assert.match(p.run('threadHtml("claude --resume sess_abc-1")'),/data-thread-copy="claude --resume sess_abc-1"/);
 assert.match(p.run('sourcesHtml([{kind:"codex",ref:"01a0-codex-src"}])'),/codex:\/\/threads\/01a0-codex-src/);

 // Clipboard fallback renders <textarea readonly> when clipboard API is unavailable, and non-Codex text when available
 const status={textContent:'',innerHTML:'',querySelector:()=>null};
 const btn={dataset:{threadCopy:'claude --resume sess_abc-1'},nextElementSibling:status};
 await Promise.all(p.listeners.click.map(fn=>fn({target:{closest:sel=>sel==='[data-thread-copy]'?btn:null}})));
 assert.match(status.innerHTML,/<textarea readonly[^>]*>claude --resume sess_abc-1<\/textarea>/);
 assert.doesNotMatch(status.innerHTML,/Codex/);

 p.ui.navigator={clipboard:{writeText:async()=>{}}};
 const okStatus={textContent:'',innerHTML:''};
 await Promise.all(p.listeners.click.map(fn=>fn({target:{closest:sel=>sel==='[data-thread-copy]'?{dataset:{threadCopy:'claude --resume sess_abc-1'},nextElementSibling:okStatus}:null}})));
 assert.match(okStatus.textContent,/Copied/);assert.doesNotMatch(okStatus.textContent,/Codex/);
});

test('AC4: Claude Desktop handoff preserves full special-character prompt and clamps only the launch URI',()=>{
 const p=page(fixture(),{saved:new Map([['gtm-brain-agent','claude']])});
 const special='Deal & margin #1\n"Quote" \'single\' Łódź 🚀';
 const u=new URL(p.run('agentLink('+JSON.stringify(special)+', "/tmp/a&b #1")'));
 assert.equal(u.protocol,'claude:');
 assert.equal(u.searchParams.get('q'),'In /tmp/a&b #1: '+special);
 assert.equal(u.searchParams.has('cwd'),false);
 const longPrompt='a'.repeat(4956)+'🚀'+'b'.repeat(200);
 const longUrl=new URL(p.run('agentLink('+JSON.stringify(longPrompt)+')'));
 let prevented=false;
 p.listeners.click.forEach(fn=>fn({preventDefault:()=>{prevented=true},target:{closest:sel=>sel==='a[href^="claude:"]'?{href:longUrl.href}:null}}));
 assert.ok(prevented);assert.equal(p.node('#claude-handoff').open,true);
 assert.equal(p.node('#claude-handoff-prompt').value,'In '+fixture().brain+': '+longPrompt);
 const decoded=new URL(p.node('#claude-handoff-open').href).searchParams.get('q');
 assert.ok(decoded.length<=5000,`expected <= 5000 chars, got ${decoded.length}`);
 assert.match(decoded,/Shortened for Claude Desktop/);
 const terminal=page(fixture(),{saved:new Map([['gtm-brain-agent','claude-cli']])});
 const terminalUrl=new URL(terminal.run('agentLink('+JSON.stringify(special)+', "/tmp/a&b #1")'));
 assert.equal(terminalUrl.protocol,'claude-cli:');
 assert.equal(terminalUrl.searchParams.get('q'),special);
 assert.equal(terminalUrl.searchParams.get('cwd'),'/tmp/a&b #1');
});

test('Claude Desktop prompt can be copied in full or selected manually when the clipboard is unavailable',async()=>{
 const p=page(fixture(),{saved:new Map([['gtm-brain-agent','claude']])});
 p.run('prepareClaudeHandoff(agentLink("Prepare for the meeting", "/tmp/Project & team"))');
 const clickCopy=()=>Promise.all(p.listeners.click.map(fn=>fn({target:{closest:sel=>sel==='#claude-handoff-copy'?{}:null}})));
 await clickCopy();
 assert.equal(p.node('#claude-handoff-prompt').selected,true);
 assert.match(p.node('#claude-handoff-status').textContent,/Select and copy/);
 let copied='';
 p.ui.navigator={clipboard:{writeText:async text=>{copied=text}}};
 await clickCopy();
 assert.equal(copied,'In /tmp/Project & team: Prepare for the meeting');
 assert.match(p.node('#claude-handoff-status').textContent,/Copied/);
});

test('the complete Claude Desktop handoff survives dashboard revision refresh',()=>{
 const D=fixture(),saved=new Map([['gtm-brain-agent','claude']]);
 const p=page(D,{saved});
 const href=p.run('agentLink("Prepare for the meeting", "/tmp/Project")');
 p.listeners.click.forEach(fn=>fn({target:{closest:sel=>sel==='a[href^="claude:"]'?{href}:null}}));
 p.run('refreshPage()');
 const restored=page(D,{saved});
 assert.equal(restored.node('#claude-handoff-notice').hidden,false);
 assert.equal(restored.node('#claude-handoff-prompt').value,'In /tmp/Project: Prepare for the meeting');
 restored.listeners.click.forEach(fn=>fn({target:{closest:sel=>sel==='#claude-handoff-view'?{}:null}}));
 restored.run('refreshPage()');
 const open=page(D,{saved});
 assert.equal(open.node('#claude-handoff').open,true);
 assert.equal(open.node('#claude-handoff-prompt').value,'In /tmp/Project: Prepare for the meeting');
});


test('AC5: activeAgent === "claude" leaves zero Codex action labels across template, dashboard-pillars, and single codex://threads/new in AGENTS',t=>{
 const P=new URL('..',import.meta.url).pathname.replace(/\/$/,'');
 const tpl=readFileSync(join(P,'scripts/gtm-brain-render/home.template.html'),'utf8');
 const newHits=tpl.split('\n').filter(l=>l.includes('codex://threads/new'));
 assert.equal(newHits.length,1,'codex://threads/new appears only in AGENTS');
 assert.match(newHits[0],/hostId:"codex"/);

 const outer=mkdtempSync(join(tmpdir(),'gtm-parity3-ac5-')),root=join(outer,'brain');
 mkdirSync(root);
 t.after(()=>{try{rmSync(outer,{recursive:true,force:true})}catch{}});
 const env={...process.env,PLUGIN_ROOT:P,GTM_BRAIN_NO_COMMIT:'1',GTM_BRAIN_NO_OPEN:'1',GTM_BRAIN_NO_COMPILE:'1',GTM_BRAIN_HOST:'claude'};
 execFileSync('git',['init','-q',root]);execFileSync('git',['-C',root,'config','commit.gpgsign','false']);
 execFileSync('bash',[`${P}/scripts/gtm-brain-setup/setup.sh`,'--company','Pillar Co','--one-liner','Testing','--owner','Ann Lee <ann@example.test>','--tools','Attio'],{cwd:root,env,stdio:'ignore'});
 execFileSync(process.execPath,[`${P}/scripts/gtm-brain-render/render.mjs`,root],{env,stdio:'ignore'});
 const D=JSON.parse(readFileSync(join(root,'work/home/data.json'),'utf8'));
 assert.doesNotMatch(JSON.stringify(D.pillars.configuration.documents),/Codex/);

 // Populate conditions that exercise all Overview/Config/Workflow/Entity/RefreshStatus labels under claude
 D.proposal={lines:2,diff:['- old','+ new']};
 D.interaction={name:'sync_crm',title:'Sync CRM',operation:'Sync CRM'};
 D.tools=[{tool:'Attio',status:'installed',test:'fail',note:'auth expired'}];
 D.plugin={installed:'0.38.4',latest:'0.38.5',status:'newer'};
 D.questions=[{id:'m_q1',at:'2026-10-01T10:00:00Z',kind:'question',context:'company',content:'Open question?',people:[],authors:['ann-lee'],tags:['brain-question'],source:[],tools:[],actions:[]}];
 D.pillars.summary_error={what:'Compile failed',at:'2026-10-01T10:00:00Z',todo:''};
 D.pillars.workflows.files=[{slug:'wf1',title:'Outbound',path:'workflows/outbound.md',ok:true,status:'paused',trigger:'every Monday',runs:[{id:'r1',started:'2026-10-01',paused:true,steps:[{n:1,title:'Step 1',status:'pending'}]}],problems:[]}];
 const p=page(D);
 p.run('renderConfig();renderInbox();renderWorkflowsTab();renderSkills();refreshStatus({status:"failed"});if(D.names[0])entSelect(D.names[0].id);');
 for(const sel of ['#ov-inbox','#ov-foundations','#cfg-docs','#cfg-about','#cfg-rules','#cfg-schema','#pw-how','#pw-files','#pw-skills','#admin-skills','#ent-detail','#freshness','#settings-preferences','#workspace-folders','#admin-tools','#cfg-sub','#wf-sub','#skills-sub','#chat-instruction']){
  assert.doesNotMatch(p.node(sel).innerHTML+p.node(sel).textContent,/\bCodex\b/,`${sel} must not contain Codex when activeAgent === "claude"`);
 }
});

test('AGY-1 AC5: host=agy selects antigravity, emits clamped antigravity://open links, and renders agy:<id> as copyable agy --resume',async t=>{
 const P=new URL('..',import.meta.url).pathname.replace(/\/$/,'');
 const outer=mkdtempSync(join(tmpdir(),'gtm-agy-ac5-')),root=join(outer,'brain'),codexHome=join(outer,'codex');
 mkdirSync(root);mkdirSync(codexHome);
 t.after(()=>{try{rmSync(outer,{recursive:true,force:true})}catch{}});
 const env={...process.env,PLUGIN_ROOT:P,GTM_BRAIN_NO_COMMIT:'1',GTM_BRAIN_NO_OPEN:'1',GTM_BRAIN_NO_COMPILE:'1',CODEX_HOME:codexHome,GTM_BRAIN_HOST:'agy'};
 execFileSync('git',['init','-q',root]);execFileSync('git',['-C',root,'config','commit.gpgsign','false']);
 execFileSync('bash',[`${P}/scripts/gtm-brain-setup/setup.sh`,'--company','Agy Co','--one-liner','Testing','--owner','Ann Lee <ann@example.test>'],{cwd:root,env,stdio:'ignore'});
 writeFileSync(join(root,'work/compile.json'),JSON.stringify({state:'done',at:'2026-10-01T00:00:00Z',contexts:'company',thread:'agy:conv-compile-1'}));
 execFileSync(process.execPath,[`${P}/scripts/gtm-brain-render/render.mjs`,root],{env,stdio:'ignore'});
 const D=JSON.parse(readFileSync(join(root,'work/home/data.json'),'utf8'));
 assert.equal(D.host,'agy');
 assert.equal(D.threads['agy:conv-compile-1'],undefined,'agy compile thread does not scan ~/.codex');

 const p=page(D);
 assert.equal(p.run('activeAgent'),'antigravity');
 assert.equal(p.node('#agent-picker').value,'antigravity');
 const draftUrl=new URL(p.run('chatDraft().href'));
 assert.equal(draftUrl.protocol,'antigravity:');
 assert.match(draftUrl.searchParams.get('prompt'),new RegExp(`^In ${D.brain.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}: `));

 const notice=p.node('#codex-notice');
 p.listeners.click.forEach(fn=>fn({target:{closest:sel=>sel==='a[href^="antigravity:"]'?{href:draftUrl.href}:null}}));
 assert.equal(notice.hidden,false);assert.match(notice.textContent,/Opening Antigravity/);

 // 5,000-char clamp preserves surrogate pairs and adds marker
 const longPrompt='a'.repeat(4920)+'🚀'+'b'.repeat(200);
 const longDecoded=new URL(p.run('agentLink('+JSON.stringify(longPrompt)+')')).searchParams.get('prompt');
 assert.ok(longDecoded.length<=5000,`expected <= 5000 chars, got ${longDecoded.length}`);
 assert.match(longDecoded,/Shortened for Antigravity link limit/);
 assert.ok(!/[\uD800-\uDBFF]$/.test(longDecoded.replace(/\n\n\[Shortened for Antigravity link limit\]$/,'')),'no trailing lone high surrogate');

 // agy:<id> sources and threadHtml render copyable agy --resume with zero codex:// links and clipboard fallback
 const srcHtml=p.run('sourcesHtml([{kind:"agy",ref:"conv_abc-1"}])');
 assert.match(srcHtml,/Antigravity/);
 assert.match(srcHtml,/data-thread-copy="agy --resume conv_abc-1"/);
 assert.doesNotMatch(srcHtml,/codex:\/\//);
 assert.doesNotMatch(p.run('sourcesHtml([{kind:"agy",ref:"bad/../id"}])'),/agy --resume|data-thread-copy|codex:\/\//);
 assert.match(p.run('threadHtml("agy:conv_abc-2")'),/data-thread-copy="agy --resume conv_abc-2"/);
 const status={textContent:'',innerHTML:'',querySelector:()=>null};
 await Promise.all(p.listeners.click.map(fn=>fn({target:{closest:sel=>sel==='[data-thread-copy]'?{dataset:{threadCopy:'agy --resume conv_abc-1'},nextElementSibling:status}:null}})));
 assert.match(status.innerHTML,/<textarea readonly[^>]*>agy --resume conv_abc-1<\/textarea>/);

 D.proposal={lines:2,diff:['- old','+ new']};
 D.interaction={name:'sync_crm',title:'Sync CRM',operation:'Sync CRM'};
 D.tools=[{tool:'Attio',status:'installed',test:'fail',note:'auth expired'}];
 D.plugin={installed:'0.38.6',latest:'0.38.7',status:'newer'};
 D.questions=[{id:'m_q1',at:'2026-10-01T10:00:00Z',kind:'question',context:'company',content:'Open question?',people:[],authors:['ann-lee'],tags:['brain-question'],source:[],tools:[],actions:[]}];
 D.pillars.summary_error={what:'Compile failed',at:'2026-10-01T10:00:00Z',todo:''};
 D.pillars.workflows.files=[{slug:'wf1',title:'Outbound',path:'workflows/outbound.md',ok:true,status:'paused',trigger:'every Monday',runs:[{id:'r1',started:'2026-10-01',paused:true,steps:[{n:1,title:'Step 1',status:'pending'}]}],problems:[]}];
 p.run('renderConfig();renderInbox();renderWorkflowsTab();renderSkills();refreshStatus({status:"failed"});if(D.names[0])entSelect(D.names[0].id);');
 for(const sel of ['#ov-inbox','#ov-foundations','#cfg-docs','#cfg-about','#cfg-rules','#cfg-schema','#pw-how','#pw-files','#pw-skills','#admin-skills','#ent-detail','#freshness','#settings-preferences','#workspace-folders','#admin-tools','#cfg-sub','#wf-sub','#skills-sub','#chat-instruction']){
  assert.doesNotMatch(p.node(sel).innerHTML+p.node(sel).textContent,/\bCodex\b/,`${sel} must not contain Codex when activeAgent === "antigravity"`);
 }
});
