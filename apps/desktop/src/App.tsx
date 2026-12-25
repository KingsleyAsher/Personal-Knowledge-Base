import {createDocumentLoads,affectedByPaths,changePath} from './document-loads';
import PalettePicker from './PalettePicker';import {validPalette,COLOR_THEMES,paletteForMode,normalizePalette} from '../main/theme-palettes.js';import './palettes.css';import './palette-surfaces.css';

import {lazy,Suspense,useCallback,useEffect,useMemo,useRef,useState} from 'react';
import type {CSSProperties} from 'react';
import MenuBar from './MenuBar';import type {AppMenu} from './MenuBar';import WorkspaceArea from './WorkspaceArea';import type {TabDragHandlers} from './WorkspaceArea';import {useWorkspace} from './useWorkspace';import {stageFile,textBytes} from './file-save';import type {RegisterExport} from './Office';
import Markdown from './Markdown';import {RelationSurface,UpgradeSurface} from './Management';import RelationPreview from './RelationPreview';import ActivityPanel from './ActivityPanel';import type {ChatContext} from './chat-context';
import {BookOpen,FileText,Search,List,Image,MessageSquare,Settings,Plus,X,Columns2,ChevronDown,ChevronRight,ChevronsLeft,Folder,FolderPlus,FilePlus,LocateFixed,Copy,FolderOpen,ExternalLink,MoreHorizontal,Save,ArrowDownAZ,Network,Trash2,Archive,Sun,Moon,Monitor,Minus,Square,RefreshCw,Upload,ArrowLeft,Check,PanelLeft,Link,Pin,FileSearch} from 'lucide-react';
import {api,fileName,parentPath,bytes,resolveLink,formatLabel} from './types';import type {Doc,FileInfo,Preview,Pane,Connection,Theme,Plan,ApiError} from './types';
import {FileIcon,IconButton,Modal,Field,Banner,Resizer,NoticeEmpty} from './components';
import Popover from './Popover';import GlobalSearch from './GlobalSearch';import HelpContent,{helpTitles} from './HelpContent';import type {HelpTopic} from './HelpContent';import {createdFileName} from './file-names';import {MAX_PANES,WORKSPACE_LAYOUT_VERSION} from './workspace-state';
import ContextMenu from './ContextMenu';import RelationWindow from './RelationWindow';import ShortcutsSettings from './ShortcutsSettings';import {panelLayout} from './panel-layout';import {safeShortcuts,shortcutFromEvent} from '../main/shortcuts.js';
import FloatingWindow from './FloatingWindow';import type {WindowLayout,WindowPlacement} from './FloatingWindow';import InboxView from './InboxView';import {raiseToolWindow,toolWindowZ} from './tool-windows';import type {ToolWindow} from './tool-windows';
import TrashView from './TrashView';import EditSwitch from './EditSwitch';import ThemeToggle from './ThemeToggle';import {beginWorkspaceDrag,endWorkspaceDrag,getWorkspaceDrag,useWorkspaceDrag} from './workspace-drag';import type {DropTarget} from './workspace-state';
import {viewChange,closeTabMotion,toolMotion,paneMotion,installSelectionMotion,flyReference,useContentMotion} from './motion';
import ServiceSettings from './ServiceSettings';import DshSidebar from './DshSidebar';
import ImagePreview from './ImagePreview';import PreviewZoom from './PreviewZoom';import TreeBranch from './TreeBranch';import FileTreeRow from './FileTreeRow';import OperationPreview from './OperationPreview';
import OriginalCategories from './OriginalCategories';
import {createTreeCache} from './tree-cache';
import InboxIcon from './InboxIcon';import {columnEditing,markdownView,setColumnEditing} from './editor-mode';
import {PanelRightOpen,PanelRightClose,Maximize2,Minimize2} from 'lucide-react';
import {PenLine,LockKeyhole} from 'lucide-react';
const Management=lazy(()=>import('./Management'));
const Office=lazy(()=>import('./Office'));const CSV=lazy(()=>import('./Office').then(m=>({default:m.CSV})));
const Editor=lazy(()=>import('./Editor'));const Pdf=lazy(()=>import('./Pdf'));
const INITIAL='10-项目/桌面客户端/需求梳理.md',PDF='40-素材资源/参考文档/工作区研究.pdf';
const defaultPanes:Pane[]=[{id:'main',weight:1,active:INITIAL,tabs:[{path:INITIAL,pinned:true},{path:'10-项目/桌面客户端/交互记录.md',pinned:true}]},{id:'second',weight:1,active:PDF,tabs:[{path:PDF,pinned:true}]}];
const initialExpanded=['','10-项目','10-项目/桌面客户端','20-知识笔记','40-素材资源','40-素材资源/参考文档','40-素材资源/附件','scripts','90-收件箱'];
const nav=[['workspace','文件工作区'],['search','搜索'],['inbox','收件箱'],['graph','关系与反向链接'],['trash','回收站'],['backups','备份与恢复'],['tasks','任务与记录'],['settings','设置']];
type Section='workspace'|'search'|'inbox'|'graph'|'trash'|'backups'|'tasks'|'settings'|'home';
type Dialog={type:string;[k:string]:any}|null;
function nowDate(n:number){return new Date(n).toLocaleString('zh-CN',{hour12:false});}
export default function App(){
 useEffect(()=>installSelectionMotion(document.querySelector<HTMLElement>('.app')!),[]);
 const motionSurface=(kind:string)=>({'data-motion-surface':toolMotion(kind),style:{viewTransitionName:toolMotion(kind)}});
 const [relationPreview,setRelationPreview]=useState(''),[relationCenter,setRelationCenter]=useState<string|null>(null),[chatContexts,setChatContexts]=useState<ChatContext[]>([]);
 const exporters=useRef(new Map<string,{sourceKey:string;export:()=>Uint8Array}>());
 const registerExport=useCallback<RegisterExport>((path,sourceKey,fn)=>{const entry={sourceKey,export:fn};exporters.current.set(path,entry);return()=>{if(exporters.current.get(path)===entry)exporters.current.delete(path);};},[]);
 const workspace=useWorkspace(defaultPanes);const {panes,activePane,setPanes,setActivePane}=workspace;
 const [connection,setConnection]=useState<Connection>({state:'connecting',capabilities:[],name:'示例资料库'}),[startupError,setStartupError]=useState('');
 const [docs,setDocs]=useState<Record<string,Doc>>({}),[selected,setSelected]=useState(INITIAL),[section,setSection]=useState<Section>('workspace');
 const [tree,setTree]=useState<Record<string,FileInfo[]>>({}),[expanded,setExpanded]=useState(new Set(initialExpanded)),[treeError,setTreeError]=useState(''),[fileSort,setFileSort]=useState('name-asc');const treeGeneration=useRef(0);
 const directoryCache=useRef(createTreeCache<{items:FileInfo[];nextOffset?:number}>());
 const [treeView,setTreeView]=useState<'directory'|'categories'>(()=>localStorage.getItem('kb-file-tree-view')==='directory'?'directory':'categories');
 const [leftSection,setLeftSection]=useState<Section>('workspace'),[popup,setPopup]=useState<'search'|'library'|'sort'|'settings'|null>(null),[libraries,setLibraries]=useState<any[]>([]);
 const [rightOpen,setRightOpen]=useState(true),[rightTab,setRightTab]=useState<'file'|'outline'|'dsh'>('file'),[leftOpen,setLeftOpen]=useState(true),[leftWidth,setLeftWidth]=useState(272),[rightWidth,setRightWidth]=useState(316);
 const [viewportWidth,setViewportWidth]=useState(innerWidth),[rightExpanded,setRightExpanded]=useState(false),[toolOrder,setToolOrder]=useState<ToolWindow[]>([]),[shortcuts,setShortcuts]=useState<Record<string,string>>(()=>safeShortcuts({}));const rightRestoreWidth=useRef(316),shortcutAction=useRef<(command:string)=>boolean>(()=>false),toolLayouts=useRef<Partial<Record<ToolWindow,WindowLayout>>>({});
 const relationSizeTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const relationOpen=toolOrder.includes('relation'),inboxOpen=toolOrder.includes('inbox'),trashOpen=toolOrder.includes('trash'),workspaceDrag=useWorkspaceDrag(),discarding=useRef(false);
 const [searchPlacement,setSearchPlacement]=useState<WindowPlacement>(),searchInvocation=useRef(0),lastPointer=useRef({x:innerWidth/2,y:innerHeight/2});
 useEffect(()=>{const track=(e:PointerEvent)=>{lastPointer.current={x:e.clientX,y:e.clientY};};window.addEventListener('pointermove',track,{passive:true});return()=>window.removeEventListener('pointermove',track);},[]);
 const [searchFocus,setSearchFocus]=useState(0),[treeDrop,setTreeDrop]=useState<string|null>(null);
 useEffect(()=>{document.body.classList.toggle('workspace-dragging',!!workspaceDrag);if(!workspaceDrag)setTreeDrop(null);return()=>document.body.classList.remove('workspace-dragging');},[workspaceDrag]);
 const sizes=panelLayout(viewportWidth,leftWidth,rightWidth,leftOpen,rightOpen,panes.length);
 useEffect(()=>{const resize=()=>setViewportWidth(innerWidth);window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize);},[]);
 const [theme,setTheme]=useState<Theme>(()=>{const choice=window.kbDesktop?.startupPreference??document.documentElement.dataset.themePreference;return ['light','dark','system'].includes(choice??'')?choice as Theme:'system';}),[systemDark,setSystemDark]=useState(matchMedia('(prefers-color-scheme: dark)').matches),[restoreTabs,setRestoreTabs]=useState(true),[keepDrafts,setKeepDrafts]=useState(true);
 const [dialog,setDialog]=useState<Dialog>(null),[formName,setFormName]=useState(''),[formParent,setFormParent]=useState(''),[formKind,setFormKind]=useState('create'),[plan,setPlan]=useState<Plan|null>(null),[dialogError,setDialogError]=useState(''),[busy,setBusy]=useState(false);
 const [pages,setPages]=useState([0]),[pageInfo,setPageInfo]=useState<{next?:number;note?:string}>({});
 const searchOffset=pages[pages.length-1];
 function setQuery(value:string){changeQuery(value);setPages([0]);}
 function setSearchMode(value:'name'|'fulltext'){changeSearchMode(value);setPages([0]);}
 const [toast,setToast]=useState(''),[context,setContext]=useState<{x:number;y:number;file:FileInfo;anchor?:HTMLElement;excerpt?:string;annotationId?:string;origin?:'tab'}|null>(null),[query,changeQuery]=useState(''),[searchMode,changeSearchMode]=useState<'name'|'fulltext'>('fulltext'),[results,setResults]=useState<FileInfo[]>([]),[searching,setSearching]=useState(false);
 const [rows,setRows]=useState<any[]>([]),[quickQuery,setQuickQuery]=useState(''),[quickResults,setQuickResults]=useState<FileInfo[]>([]),[quickIndex,setQuickIndex]=useState(0),[chatDraft,setChatDraft]=useState(()=>localStorage.getItem('kb-dsh-draft')??''),[drafts,setDrafts]=useState<Record<string,any>>({});
 const [dropActive,setDropActive]=useState(false),[treeNext,setTreeNext]=useState<Record<string,number|undefined>>({});
 useEffect(()=>{localStorage.setItem('kb-dsh-draft',chatDraft);},[chatDraft]);
 const docsRef=useRef(docs),panesRef=useRef(panes),connectionRef=useRef(connection),activeRef=useRef(activePane),loaded=useRef(false),toastTimer=useRef<ReturnType<typeof setTimeout>|null>(null),seq=useRef(0),refreshTimer=useRef<ReturnType<typeof setTimeout>|null>(null),chatInput=useRef<HTMLTextAreaElement>(null),sortRef=useRef(fileSort);
 docsRef.current=docs;panesRef.current=panes;connectionRef.current=connection;activeRef.current=activePane;
 const inspectorBody=useRef<HTMLDivElement>(null);useContentMotion(inspectorBody,rightTab);
 const [palette,setPalette]=useState(()=>{const value=window.kbDesktop?.startupPalette??document.documentElement.dataset.palette;return normalizePalette(value);});
 useEffect(()=>{document.documentElement.dataset.palette=palette;localStorage.setItem('kb-palette',palette);},[palette]);
 const paletteIntent=useRef<{value:string;anchor?:DOMRect}|undefined>(undefined),paletteJob=useRef<Promise<void>|undefined>(undefined);
 function choosePalette(value:string,anchor?:DOMRect){
  if(!validPalette(value))return;paletteIntent.current={value,anchor};if(paletteJob.current)return;
  const job=(async()=>{let applied=palette;for(;;){const next=paletteIntent.current!;if(applied!==next.value){await viewChange(()=>{document.documentElement.dataset.palette=next.value;setPalette(next.value);const mode=COLOR_THEMES.find(t=>t.id===next.value)?.preferredMode;if(mode){document.documentElement.dataset.theme=mode;setTheme(mode);}},{kind:'theme',anchor:next.anchor});applied=next.value;}if(paletteIntent.current!.value!==applied)continue;const preferred=COLOR_THEMES.find(t=>t.id===applied)?.preferredMode;await api('preferences',{palette:applied,...(preferred?{theme:preferred}:{})});if(paletteIntent.current!.value===applied)break;}})();
  paletteJob.current=job;void job.catch(fail).finally(()=>{if(paletteJob.current===job){paletteJob.current=undefined;paletteIntent.current=undefined;}});
 }
 useEffect(()=>{setRelationCenter(null);setRelationPreview('');},[connection.library?.instanceId]);
 const effectiveTheme=theme==='system'?(systemDark?'dark':'light'):theme;
 const activePath=panes.find(p=>p.id===activePane)?.active??panes[0]?.active??'',active=docs[activePath];
 const notify=useCallback((message:string)=>{setToast(message);if(toastTimer.current)clearTimeout(toastTimer.current);toastTimer.current=setTimeout(()=>setToast(''),6000);},[]);
 const fail=useCallback((e:ApiError)=>{notify((e.code?e.code+' · ':'')+e.message);},[notify]);
 const run=(fn:()=>Promise<unknown>)=>{void fn().catch(fail);};
 const closeDialog=useCallback(()=>{const update=()=>{setDialog(null);setDialogError('');setPlan(null);};if(dialog?.type==='quick')update();else viewChange(update,{target:'kb-modal',kind:'panel'});},[dialog?.type]);
 function showDialog(d:NonNullable<Dialog>){const update=()=>{setPopup(null);setDialogError('');setPlan(null);setBusy(false);setDialog(d);};if(d.type==='quick')update();else viewChange(update,{target:'kb-modal',kind:'panel'});}
 function bringTool(kind:ToolWindow){setToolOrder(order=>raiseToolWindow(order,kind));}
 function closeTool(kind:ToolWindow){viewChange(()=>setToolOrder(order=>order.filter(k=>k!==kind)),{target:toolMotion(kind),kind:'panel'});}
 function openTool(kind:'relation'|'inbox'|'trash'|'backups'|'tasks'){if(toolOrder.includes(kind)){bringTool(kind);return;}viewChange(()=>applyOpenTool(kind),{target:toolMotion(kind),kind:'panel'});}
 function applyOpenTool(kind:'relation'|'inbox'|'trash'|'backups'|'tasks'){if((kind==='backups'||kind==='tasks')&&!toolOrder.includes(kind)){const size=toolLayouts.current[kind]??{width:620,height:490};toolLayouts.current[kind]={...size,left:(innerWidth-size.width)/2,top:(innerHeight-size.height)/2};}setPopup(p=>p==='search'?p:null);bringTool(kind);if(section===(kind==='relation'?'graph':kind))setSection('workspace');}
 function enterFull(kind:'relation'|'inbox'|'trash'|'backups'|'tasks'|'search'|'settings'){viewChange(()=>{setPopup(null);setToolOrder([]);setSection(kind==='relation'?'graph':kind);},{target:toolMotion(kind),kind:'panel'});}
 function returnFloating(kind:'relation'|'inbox'|'trash'|'backups'|'tasks'|'search'|'settings'){viewChange(()=>{setSection('workspace');if(kind==='relation'||kind==='inbox'||kind==='trash'||kind==='backups'||kind==='tasks')applyOpenTool(kind);else{setPopup(kind);bringTool(kind);if(kind==='search')setSearchFocus(n=>n+1);}},{target:toolMotion(kind),kind:'panel'});}
 function pageHeading(title:string,kind:'relation'|'inbox'|'trash'|'backups'|'tasks'|'search'|'settings'){return <div className="workspace-page-heading"><h1>{title}</h1><IconButton label={'缩小'+title+'界面'} onClick={()=>returnFloating(kind)}><Minimize2 size={17}/></IconButton></div>;}
 function showSearch(nearPointer=false){
  const revision=++searchInvocation.current,open=()=>viewChange(()=>{setContext(null);setPopup('search');bringTool('search');setSearchFocus(n=>n+1);},{target:toolMotion('search'),kind:'panel'});
  if(!nearPointer){setSearchPlacement(undefined);open();return;}
  const place=(point:{x:number;y:number})=>{if(revision!==searchInvocation.current)return;setSearchPlacement({left:point.x+12,top:point.y+12,revision});open();};
  void api<{x:number;y:number}>('pointer').then(place).catch(()=>place(lastPointer.current));
 }
 function togglePopup(kind:NonNullable<typeof popup>){if(kind==='search'){showSearch();return;}viewChange(()=>{setPopup(p=>p===kind?null:kind);if(popup!==kind)bringTool(kind);},{target:toolMotion(kind),kind:'popover'});if(kind==='library'){void showLeft(true);run(async()=>setLibraries(await api('libraries')));}}
 const policyEpoch=useRef(0);
 const pendingRefreshPaths=useRef<Set<string>|null|undefined>(undefined);
 const documentLoads=useRef(createDocumentLoads<Doc>());
 async function loadDoc(path:string,force=false,discard=false){
  if(docsRef.current[path]&&!force)return docsRef.current[path];
  const d=await documentLoads.current(changePath(path),()=>readDoc(path),force);
  setDocs(v=>v[path]?.dirty&&!discard?v:{...v,[path]:{...d,mode:v[path]?.mode??d.mode}});return d;
 }
 async function readDoc(path:string):Promise<Doc>{
  const epoch=policyEpoch.current;
  const preview=await api<Preview>('preview',{path});let text=preview.text??'',revision:string|undefined;
  if(preview.kind==='markdown'&&preview.file.access.canEdit){const raw=await api('read',{path});text=raw.text;revision=raw.revision;}
  if(preview.kind==='docx'||preview.kind==='xlsx')text='{}';if(preview.kind!=='markdown')revision=preview.file.revision;
  if(epoch!==policyEpoch.current)return readDoc(path);
  const d:Doc={path,preview,text,savedText:text,revision,dirty:false,mode:docsRef.current[path]?.mode??'read'};
  return d;
 }
 async function openFile(path:string,paneId?:string,pinned=true,force=false){
  await loadDoc(path,force);const update=()=>{setSelected(path);setSection('workspace');workspace.open(path,paneId,pinned);};if(section!=='workspace')viewChange(update,{kind:'layout'});else if(!paneId&&!panesRef.current.some(p=>!p.tabs.length||p.tabs.some(t=>t.path===path))&&panesRef.current.length<MAX_PANES)viewChange(update,{kind:'layout'});else update();
 }
 async function splitFile(path:string){
  if(panesRef.current.length>=MAX_PANES){notify('最多四个预览栏，可将标签拖入已有栏合并');return;}
  await loadDoc(path);viewChange(()=>{setSelected(path);setSection('workspace');workspace.add(activeRef.current,path);},{kind:'layout'});
 }
 async function dropFile(path:string,target:DropTarget){await loadDoc(path);viewChange(()=>{setSelected(path);setSection('workspace');workspace.place(path,target);},{kind:'layout'});}
 function dragFile(path:string,source:'tree'|'search',transfer:DataTransfer){beginWorkspaceDrag(transfer,{kind:'file',path,source});setSection('workspace');}
 async function moveTreeFile(path:string,parent:string){
  if(parentPath(path)===parent)return;if(docsRef.current[path]?.dirty){notify('请先保存该文件，再移动到其他目录。');return;}
  const file=await api<FileInfo>('stat',{path});if(!file.access.canMove)throw Error('此文件不能移动');
  setFormKind('move');setFormName(file.name);setFormParent(parent);showDialog({type:'operation',operation:'move',file});setBusy(true);
  try{setPlan(await api('plan',{operation:'move',path:file.path,revision:file.revision,destination:[parent,file.name].filter(Boolean).join('/')}));}catch(e:any){setDialogError(e.message);}finally{setBusy(false);}
 }
 function folderDropHandlers(parent:string){return {
  onDragOver:(e:React.DragEvent)=>{const item=getWorkspaceDrag(e.dataTransfer);if(item?.kind!=='file')return;e.preventDefault();e.stopPropagation();setTreeDrop(parent);e.dataTransfer.dropEffect=parentPath(item.path)===parent?'none':'move';},
  onDragLeave:(e:React.DragEvent)=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setTreeDrop(null);},
  onDrop:(e:React.DragEvent)=>{const item=getWorkspaceDrag(e.dataTransfer,true);if(item?.kind!=='file')return;e.preventDefault();e.stopPropagation();setTreeDrop(null);endWorkspaceDrag();run(()=>moveTreeFile(item.path,parent));}
 };}
 async function loadMore(parent:string){
  const previous=directoryCache.current.get(parent);if(previous?.nextOffset===undefined||!directoryCache.current.fresh(parent))return;
  const generation=treeGeneration.current,offset=previous.nextOffset;
  const r=await api('list',{parent,offset,sort:fileSort});
  if(generation!==treeGeneration.current||directoryCache.current.get(parent)!==previous)return;
  const page={items:[...previous.items,...r.items],nextOffset:r.nextOffset};directoryCache.current.set(parent,page);
  setTree(v=>({...v,[parent]:page.items}));setTreeNext(v=>({...v,[parent]:page.nextOffset}));
 }
 async function switchLibrary(action:()=>Promise<any>){for(const d of Object.values(docsRef.current).filter(d=>d.dirty))await api('drafts',{path:d.path,text:d.text,revision:d.revision,originalKey:d.preview.originalKey,bom:d.preview.bom});const r=await action();if(!r?.cancelled)location.reload();}
 async function refreshTree(sort=fileSort,parents=[...expanded],force=true){
  if(force){treeGeneration.current++;directoryCache.current.invalidate(p=>parents.includes(p));}
  const values=await Promise.allSettled(parents.map(async p=>{
   const page=await directoryCache.current.read(p,()=>api('list',{parent:p,offset:0,sort}));
   if(page&&directoryCache.current.fresh(p)&&directoryCache.current.get(p)===page){
    setTree(v=>({...v,[p]:page.items}));setTreeNext(v=>({...v,[p]:page.nextOffset}));
   }
  }));
  const failed=values.find(v=>v.status==='rejected');setTreeError(failed?.status==='rejected'?failed.reason.message:'');
 }
 async function boot(){
  const data=await api('init');setConnection(data.connection);setStartupError(data.error?.message??'');setTheme(data.preferences.theme??'system');setPalette(normalizePalette(data.preferences.palette));setFileSort(data.preferences.fileSort??'name-asc');setShortcuts(safeShortcuts(data.preferences.shortcuts));setRestoreTabs(data.preferences.restoreTabs!==false);setKeepDrafts(data.preferences.keepDrafts!==false);setDrafts(data.drafts??{});
  const rs=data.preferences.relationWindowSize;if(rs&&Number.isFinite(rs.width)&&Number.isFinite(rs.height))toolLayouts.current.relation={left:Math.max(48,(innerWidth-rs.width)/2),top:Math.max(44,(innerHeight-rs.height)/2),width:rs.width,height:rs.height};
  const roots=data.connection.synthetic===false?['']:initialExpanded;setExpanded(new Set(roots));
  let ps=data.connection.synthetic===false?[]:defaultPanes;
  if(data.preferences.restoreTabs!==false&&Array.isArray(data.workspace?.panes)){ps=data.workspace.panes.map((p:Pane,i:number)=>({...p,weight:p.weight??(data.workspace.panes.length===2?(i===0?(data.workspace.splitRatio??58.3):(100-(data.workspace.splitRatio??58.3))):1)}));setLeftWidth(data.workspace.leftWidth??272);setRightWidth(data.workspace.rightWidth??316);setRightOpen(data.workspace.rightOpen!==false);setRightTab(data.workspace.rightTab??'file');}
  workspace.restore(ps,data.workspace?.activePane,data.workspace?.layoutVersion);loaded.current=true;
  if(data.connection.state==='ready'){await Promise.allSettled([...new Set<string>(ps.filter((p:Pane)=>p.active).map((p:Pane)=>p.active))].map(path=>loadDoc(path)));if(Object.keys(data.drafts??{}).length)showDialog({type:'drafts',items:data.drafts});}
 }
 useEffect(()=>{void boot().catch(e=>setStartupError(e.message));return()=>{if(toastTimer.current)clearTimeout(toastTimer.current);if(relationSizeTimer.current)clearTimeout(relationSizeTimer.current);};},[]);
 useEffect(()=>{const q=matchMedia('(prefers-color-scheme: dark)');const handler=()=>setSystemDark(q.matches);q.addEventListener('change',handler);return()=>q.removeEventListener('change',handler);},[]);
 useEffect(()=>{document.documentElement.dataset.theme=effectiveTheme;localStorage.setItem('kb-preview-theme',JSON.stringify(theme));},[theme,effectiveTheme]);
 useEffect(()=>{if(!loaded.current)return;const t=setTimeout(()=>void api('workspace',{panes,activePane,leftWidth,rightWidth,rightOpen,rightTab,layoutVersion:WORKSPACE_LAYOUT_VERSION}).catch(fail),250);return()=>clearTimeout(t);},[panes,activePane,leftWidth,rightWidth,rightOpen,rightTab]);
 useEffect(()=>{treeGeneration.current++;directoryCache.current.clear();setTree({});setTreeNext({});},[connection.library?.instanceId]);
 useEffect(()=>{
  if(!loaded.current||connection.state!=='ready')return;
  if(sortRef.current!==fileSort){sortRef.current=fileSort;treeGeneration.current++;directoryCache.current.clear();setTree({});setTreeNext({});void api('preferences',{fileSort}).catch(fail);}
  if(treeView==='directory'&&leftSection==='workspace'&&leftOpen)void refreshTree(fileSort,[...expanded].filter(p=>!directoryCache.current.fresh(p)),false);
 },[expanded,fileSort,connection.state,connection.library?.instanceId,treeView,leftSection,leftOpen]);
 useEffect(()=>{
  if(!loaded.current||!keepDrafts)return;const dirty=Object.values(docs).filter(d=>d.dirty);
  const t=setTimeout(()=>{if(discarding.current)return;for(const d of dirty)void api('drafts',{path:d.path,text:d.text,revision:d.revision,originalKey:d.preview.originalKey,bom:d.preview.bom}).catch(fail);},400);return()=>clearTimeout(t);
 },[docs,keepDrafts]);
 useEffect(()=>window.kbDesktop?.onEvent((e:any)=>{
  if(e.policyChanged)policyEpoch.current++;
  if(e.policyChanged){treeGeneration.current++;directoryCache.current.clear();setTree({});setTreeNext({});}
  const reconnected=e.type==='connection.changed'&&e.state==='ready'&&connectionRef.current.state!=='ready';
  if(e.type==='connection.changed'){connectionRef.current={...connectionRef.current,state:e.state};setConnection(c=>({...c,state:e.state}));}
  if(loaded.current&&reconnected)for(const d of Object.values(docsRef.current))if(d.preview.resourceHandle&&!d.dirty)void loadDoc(d.path,true).catch(fail);
  if(e.type==='snapshot.required'&&!e.policyChanged&&(e.indexOnly||e.stateOnly)){return;}
  if(loaded.current&&(e.type==='snapshot.required'||reconnected)){
   treeGeneration.current++;
   const paths=Array.isArray(e.paths)?e.paths:undefined;
   directoryCache.current.invalidate(p=>e.catalogChanged||!paths||affectedByPaths(p,paths)||paths.some((f:string)=>changePath(parentPath(f))===changePath(p)));
   if(reconnected||e.policyChanged||!Array.isArray(e.paths))pendingRefreshPaths.current=null;else if(pendingRefreshPaths.current!==null){pendingRefreshPaths.current??=new Set();for(const path of e.paths)pendingRefreshPaths.current.add(path);}
   if(refreshTimer.current)clearTimeout(refreshTimer.current);
   refreshTimer.current=setTimeout(()=>{const paths=pendingRefreshPaths.current;pendingRefreshPaths.current=undefined;const affects=(path:string)=>affectedByPaths(path,paths);if(treeView==='directory'&&leftSection==='workspace'&&leftOpen)void refreshTree(fileSort,[...expanded].filter(p=>!directoryCache.current.fresh(p)),false);for(const d of Object.values(docsRef.current).filter(d=>affects(d.path)))void api<FileInfo>('stat',{path:d.path}).then(f=>{if(d.blocked||f.revision!==d.preview.file.revision){if(d.dirty)setDocs(v=>({...v,[d.path]:{...v[d.path],blocked:false,preview:{...v[d.path].preview,file:f},external:f.revision!==d.preview.file.revision}}));else void loadDoc(d.path,true).catch(fail);}}).catch((e:ApiError)=>{if(['FORBIDDEN','PRIVATE_HIDDEN','UNAUTHORIZED'].includes(e.code??''))setDocs(v=>v[d.path]?{...v,[d.path]:{...v[d.path],blocked:true}}:v);if(['NOT_FOUND','ENOENT'].includes(e.code??''))setDocs(v=>({...v,[d.path]:{...v[d.path],missing:true}}));});},140);
  }
  if(e.type==='close.requested'){if(Object.values(docsRef.current).some(d=>d.dirty))showDialog({type:'unsaved',window:true});else void api('window',{action:'close'});}
 }),[expanded,section,leftSection,fileSort,treeView,leftOpen]);
 const themeIntent=useRef<Theme|undefined>(undefined),themeJob=useRef<Promise<void>|undefined>(undefined);
 function toggleTheme(){return changeTheme((themeIntent.current??effectiveTheme)==='dark'?'light':'dark');}
 function changeTheme(t:Theme){
  themeIntent.current=t;if(themeJob.current)return themeJob.current;
  const job=(async()=>{
   document.documentElement.dataset.themeBusy='true';let applied=theme;
   try{for(;;){const next=themeIntent.current!;if(next!==applied){await viewChange(()=>{const mode=next==='system'?(systemDark?'dark':'light'):next;document.documentElement.dataset.theme=mode;const current=document.documentElement.dataset.palette??'default',linked=paletteForMode(current,mode);if(linked!==current){document.documentElement.dataset.palette=linked;setPalette(linked);}setTheme(next);},{kind:'theme'});applied=next;}if(themeIntent.current!==applied)continue;await api('preferences',{theme:applied,palette:document.documentElement.dataset.palette??'default'});if(themeIntent.current===applied)break;}}
   finally{delete document.documentElement.dataset.themeBusy;}
  })();themeJob.current=job;
  void job.finally(()=>{if(themeJob.current===job){themeJob.current=undefined;themeIntent.current=undefined;}}).catch(()=>{});return job;
 }
 function showLeft(open:boolean){if(leftOpen===open)return Promise.resolve();return viewChange(()=>setLeftOpen(open),{target:'kb-explorer',kind:'layout'});}
 function showRight(open:boolean,tab?:'file'|'outline'|'dsh'){if(rightOpen===open){if(open&&tab)setRightTab(tab);return Promise.resolve();}return viewChange(()=>{setRightOpen(open);if(tab)setRightTab(tab);},{target:'kb-inspector',kind:'layout'});}
 function openDsh(){void showRight(true,'dsh').then(()=>document.querySelector<HTMLTextAreaElement>('[aria-label="DSH 本地输入草稿"]')?.focus({preventScroll:true}));}
 useEffect(()=>{const onKey=(e:KeyboardEvent)=>{if(e.isComposing||e.defaultPrevented)return;const target=e.target as HTMLElement;if(target.closest?.('[data-shortcut-recorder]'))return;if(e.key==='Escape')setContext(null);const chord=shortcutFromEvent(e),entry=Object.entries(shortcuts).find(([,binding])=>binding&&binding===chord);if(entry&&shortcutAction.current(entry[0])){e.preventDefault();e.stopImmediatePropagation();}else if(!entry&&chord==='Ctrl+F'&&shortcuts.find!=='Ctrl+F'&&target.closest?.('.cm-editor')){e.preventDefault();e.stopImmediatePropagation();}};window.addEventListener('keydown',onKey,true);return()=>window.removeEventListener('keydown',onKey,true);},[shortcuts]);
 async function saveShortcuts(value:Record<string,string>){const p=await api('preferences',{shortcuts:value});setShortcuts(safeShortcuts(p.shortcuts));notify('快捷键已保存');}
 function findCurrent(){if(!active?.preview.file.access.canEdit||!['markdown','text'].includes(active.preview.kind))return;if(!columnEditing(panesRef.current.find(p=>p.id===activePane),activePath,active.preview.kind,true,active.mode)){notify('请先打开该栏的编辑开关，再使用编辑器查找');return;}setSection('workspace');setTimeout(()=>window.dispatchEvent(new Event('editor-find')),200);}
 function toggleRightSize(){const width=Math.max(260,Math.min(rightExpanded?rightRestoreWidth.current:sizes.rightMax,sizes.rightMax));if(!rightExpanded)rightRestoreWidth.current=sizes.right;const update=()=>{setRightWidth(width);setRightExpanded(!rightExpanded);};if(Math.abs(width-sizes.right)<.5)update();else viewChange(update,{target:'kb-inspector',kind:'layout'});}
 shortcutAction.current=command=>{
  if(command==='quickSearch'||command==='search'){showSearch(true);return true;}
  if(dialog||document.activeElement?.closest('.workspace-popover,.context-menu,.relation-window'))return false;
  if(command==='quickOpen'){setQuickQuery('');showDialog({type:'quick'});}
  else if(command==='save')run(()=>saveDoc(activePath));
  else if(command==='find')findCurrent();
  else if(command==='dsh')openDsh();
  else if(command==='toggleLeft')void showLeft(!leftOpen);
  else if(command==='toggleRight')void showRight(!rightOpen);
  else if(command==='closeTab'){if(activePath)closeTab(activePane,activePath);}
  else if(command==='relations')openTool('relation');
  else if(command==='rename'){if((document.activeElement as HTMLElement)?.closest('input,textarea,[contenteditable=true]'))return false;const file=Object.values(tree).flat().find(f=>f.path===selected);if(file)operation('move',file);}
  else return false;return true;
 };
 useEffect(()=>{const close=(e:PointerEvent)=>{if(!(e.target as HTMLElement).closest('.context-menu'))setContext(null);};window.addEventListener('pointerdown',close);return()=>window.removeEventListener('pointerdown',close);},[]);
 useEffect(()=>{if(dialog?.type!=='quick')return;let current=true;const t=setTimeout(()=>{if(!quickQuery.trim()){setQuickResults(Object.values(docsRef.current).map(d=>d.preview.file));return;}api('search',{query:quickQuery,mode:'name'}).then(r=>{if(current){setQuickResults(r.items);setQuickIndex(0);}}).catch(e=>{if(current)fail(e);});},150);return()=>{current=false;clearTimeout(t);};},[quickQuery,dialog?.type,connection.library?.instanceId]);
 useEffect(()=>{
  const request=++seq.current;
  setResults([]);setPageInfo({});
  if(section!=='search'||!query.trim()||connection.state!=='ready'){setSearching(false);return;}
  setSearching(true);
  const t=setTimeout(()=>{
   api('search',{query:query.trim(),mode:searchMode,...(searchMode==='fulltext'?{offset:searchOffset}:{})})
    .then(r=>{if(seq.current===request){
      setResults(r.items);
      if(searchMode==='fulltext')setPageInfo({next:r.more&&r.nextOffset>searchOffset?r.nextOffset:undefined,note:r.coverageNote});
    }})
    .catch(e=>{if(seq.current===request)fail(e);})
    .finally(()=>{if(seq.current===request)setSearching(false);});
  },180);
  return()=>{clearTimeout(t);seq.current++;};
 },[query,searchMode,searchOffset,section,connection.state,connection.library?.instanceId]);
 // The other sections own their data (ActivityPanel, RelationSurface, etc.).
 useEffect(()=>{
  if(section!=='home')return;
  let current=true;setRows([]);
  void api('libraries').then(items=>{if(current)setRows(items);}).catch(e=>{if(current)fail(e);});
  return()=>{current=false;};
 },[section,connection.state,connection.library?.instanceId]);
 function exportDocument(path:string){const entry=exporters.current.get(path),doc=docsRef.current[path];if(!entry||entry.sourceKey!==doc?.preview.originalKey)throw Error('文档编辑器仍在加载，请稍后保存');return entry.export();}
 async function saveDoc(path:string){
  const d=docsRef.current[path];if(!d||!d.dirty)return;if(d.blocked)throw Error('此资料目前不可访问，请恢复权限后再保存');
  if(!d.revision||!d.preview.file.access.canEdit)throw Error('此文档不能原地编辑');
  try{
   const binary=d.preview.kind==='docx'||d.preview.kind==='xlsx';
   const data=binary?exportDocument(path):textBytes(d.text,d.preview.bom);if(!data)throw Error('文档编辑器仍在加载，请稍后保存');
   const result=d.preview.kind==='markdown'?await api('save',{path,expectedRevision:d.revision,text:d.text,requestId:crypto.randomUUID()}):await api('fileReplace',{path,expectedRevision:d.revision,stageId:await stageFile(path,data),requestId:crypto.randomUUID()});
   const f=await api<FileInfo>('stat',{path});
   setDocs(v=>({...v,[path]:{...v[path],savedText:d.text,revision:result.revision,dirty:v[path].text!==d.text,external:false,preview:{...v[path].preview,file:f,text:d.text}}}));
   await api('drafts',{remove:path});notify('已保存 '+fileName(path));
  }catch(e:any){
   if(e.code==='CONFLICT'){
    if(d.preview.kind==='docx'||d.preview.kind==='xlsx'){showDialog({type:'officeConflict',path});return false;}
    const fresh=d.preview.kind==='markdown'?null:await api<Preview>('preview',{path});const disk=fresh?{text:fresh.text??'',revision:fresh.file.revision,preview:fresh}:await api('read',{path});showDialog({type:'conflict',path,disk});return false;
   }
   throw e;
  }
  return true;
 }
 function editDoc(path:string,text:string,paneId:string){const pane=panesRef.current.find(p=>p.id===paneId);if(!pane||pane.editing===false||!docsRef.current[path]?.preview.file.access.canEdit)return;setDocs(v=>({...v,[path]:{...v[path],text,dirty:text!==v[path].savedText}}));}
 function renderedPaneWidths(){return panesRef.current.map(p=>document.querySelector<HTMLElement>('[data-motion-surface="'+paneMotion(p.id)+'"]')?.getBoundingClientRect().width??0);}
 function closeTab(paneId:string,path:string,confirmed=false){
  if(docsRef.current[path]?.dirty&&!confirmed){showDialog({type:'unsaved',path,paneId});return;}
  const pane=panesRef.current.find(p=>p.id===paneId);
  if(pane?.active===path){const index=pane.tabs.findIndex(t=>t.path===path),remaining=pane.tabs.filter(t=>t.path!==path),next=remaining[Math.min(index,remaining.length-1)]?.path;if(next&&!docsRef.current[next])void loadDoc(next).catch(fail);}
  const removesPane=pane?.tabs.length===1,widths=removesPane?renderedPaneWidths():undefined;
  if(removesPane)viewChange(()=>workspace.close(paneId,path,widths),{kind:'panel',layout:true,axis:'x'});
  else closeTabMotion(()=>workspace.close(paneId,path),paneMotion(paneId),path);
 }
 async function keepAndClose(){
  for(const d of Object.values(docsRef.current).filter(d=>d.dirty))await api('drafts',{path:d.path,text:d.text,revision:d.revision,originalKey:d.preview.originalKey,bom:d.preview.bom});
  if(dialog?.window)await api('window',{action:'close'});else{closeDialog();closeTab(dialog!.paneId,dialog!.path,true);}
 }
 async function saveAndClose(){
  for(const d of Object.values(docsRef.current).filter(d=>d.dirty)){if(await saveDoc(d.path)===false)return;}
  if(dialog?.window)await api('window',{action:'close'});else{closeDialog();closeTab(dialog!.paneId,dialog!.path,true);}
 }
 async function discardAndClose(){
  const paths=dialog?.window?Object.values(docsRef.current).filter(d=>d.dirty).map(d=>d.path):[dialog!.path];discarding.current=true;
  try{
   for(const path of paths)await api('drafts',{remove:path});
   setDocs(v=>Object.fromEntries(Object.entries(v).map(([path,d])=>[path,paths.includes(path)?{...d,text:d.savedText,dirty:false}:d])));
   if(dialog?.window)await api('window',{action:'close'});else{await loadDoc(dialog!.path,true,true);closeDialog();closeTab(dialog!.paneId,dialog!.path,true);}
  }finally{discarding.current=false;}
 }
 function operation(kind:string,file?:any,copyText?:string){
  if(file&&Object.values(docsRef.current).some(d=>d.dirty&&(d.path===file.path||file.type==='directory'&&d.path.startsWith(file.path+'/')))&&['move','trash'].includes(kind)){notify('请先保存该文档，再执行文件操作');return;}
  setFormKind(kind);setFormName(file?.name??(file?.path?fileName(file.path):kind==='mkdir'?'新建文件夹':'新的笔记.md'));
  setFormParent(file?parentPath(file.path):active?parentPath(active.path):'20-知识笔记');
  showDialog({type:'operation',operation:kind,file,copyText});
 }
 async function planOperation(){
  const kind=formKind,filename=kind==='create'?createdFileName(formName,'md'):formName.trim(),destination=[formParent.trim(),filename].filter(Boolean).join('/');if(kind==='create')setFormName(filename);
  const args:any={operation:kind};
  if(['create','mkdir','move','restore'].includes(kind))args.destination=destination;
  if(['move','trash'].includes(kind)){args.path=dialog!.file.path;args.revision=dialog!.file.revision;}
  if(['restore','purge'].includes(kind))args.path=dialog!.file.id;
  const prepared=await api<Plan>('plan',args);setPlan(prepared);return prepared;
 }
 async function commitOperation(prepared=plan){
  const p=prepared;if(!p)throw Error('操作计划尚未就绪');const old=dialog!.file?.path;
  const text=dialog!.copyText??('# '+formName.replace(/\.md$/i,'')+'\n\n');
  const result=await api('commit',{planId:p.id,...(formKind==='create'?{text}:{})});
  closeDialog();notify('操作已完成');await refreshTree();
  if(formKind==='move'&&old){
   setPanes(ps=>ps.map(p=>({...p,active:p.active===old?result.path:p.active,tabs:p.tabs.map(t=>t.path===old?{...t,path:result.path}:t)})));
   setDocs(ds=>{const next={...ds};delete next[old];return next;});await openFile(result.path,activeRef.current,true,true);
  }else if(['create','restore'].includes(formKind)){const f=await api<FileInfo>('stat',{path:result.path});if(f.type==='directory'){setExpanded(v=>new Set([...v,parentPath(result.path),result.path]));}else await openFile(result.path,activeRef.current,true);}
  else if(formKind==='trash'&&old){const removed=(path:string)=>path===old||path.startsWith(old+'/');viewChange(()=>setPanes(ps=>ps.map(p=>({...p,tabs:p.tabs.filter(t=>!removed(t.path)),active:removed(p.active)?'':p.active}))),{kind:'layout'});setDocs(ds=>Object.fromEntries(Object.entries(ds).filter(([path])=>!removed(path))));if(removed(selected))setSelected('');}
 }
 async function dialogAction(fn:()=>Promise<unknown>){setBusy(true);setDialogError('');try{await fn();}catch(e:any){setDialogError((e.code?e.code+' · ':'')+e.message);}finally{setBusy(false);}}
 function selectSection(s:Section){setContext(null);setLeftSection('workspace');if(['graph','inbox','trash','backups','tasks'].includes(s)){openTool((s==='graph'?'relation':s) as 'relation'|'inbox'|'trash'|'backups'|'tasks');return;}const update=()=>{setPopup(null);setToolOrder([]);setLeftOpen(true);setSection(s);};if(s===section&&leftOpen)update();else viewChange(update,{kind:s===section?'layout':'page',layout:!leftOpen,direction:nav.findIndex(([id])=>id===s)>=nav.findIndex(([id])=>id===section)?1:-1});}
 function previewRelation(path:string){viewChange(()=>{setRelationPreview(path);bringTool('relationPreview');},{target:toolMotion('relationPreview'),kind:'panel'});}
 async function addChatContext(file:FileInfo,excerpt?:string,annotationId?:string){
  if(file.type!=='file')throw Error('请选择具体文件后添加到对话');
  const library=connectionRef.current.library;if(!library)throw Error('知识库尚未连接');
  let savedNote='';if(annotationId){const detail=await api('knowledge',{operation:{op:'atlas.detail',path:file.path},write:false}),annotation=detail.annotations?.find((a:any)=>a.id===annotationId);if(!annotation)throw Error('这条批注已不存在，请重新选择');excerpt=annotation.quote;savedNote=annotation.note??'';}
  if(excerpt&&excerpt.length>65536)throw Error('单次选中文字过长，请缩小范围');
  const item:ChatContext={...library,documentId:file.id,path:file.path,revision:file.revision,label:file.name,kind:annotationId?'annotation':excerpt?'excerpt':'file',...(excerpt?{excerpt}:{}),...(annotationId?{annotationId}:{}),...(savedNote?{note:savedNote}:{})};
  setChatContexts(items=>[...items.filter(i=>!(i.path===item.path&&i.excerpt===item.excerpt&&i.annotationId===item.annotationId)),item].slice(-20));openDsh();flyReference(file.path,file.name);notify('已添加到对话上下文，发送前可以移除');
 }
 useEffect(()=>{const selected=(event:Event)=>{const e=event as CustomEvent<{path:string;text:string;x:number;y:number}>;const d=docsRef.current[e.detail.path];if(d)setContext({x:e.detail.x,y:e.detail.y,file:d.preview.file,excerpt:e.detail.text});};window.addEventListener('kb-context-selection',selected);return()=>window.removeEventListener('kb-context-selection',selected);},[]);
 async function addChatFile(path:string){await addChatContext(await api<FileInfo>('stat',{path}));}
 function tabContext(e:React.MouseEvent,path:string){e.preventDefault();e.stopPropagation();const point={x:e.clientX,y:e.clientY},anchor=e.currentTarget as HTMLElement;setContext(null);run(async()=>{const file=docsRef.current[path]?.preview.file??await api<FileInfo>('stat',{path});setContext({...point,file,anchor,origin:'tab'});});}
 function selectedContext(e:React.MouseEvent){
  if(e.defaultPrevented)return;const target=e.target as HTMLElement,host=target.closest<HTMLElement>('[data-document-path],[data-source-path]');if(!host)return;
  const path=host.dataset.documentPath??host.dataset.sourcePath;if(!path)return;const fieldText=(target instanceof HTMLInputElement||target instanceof HTMLTextAreaElement)&&target.selectionStart!=null&&target.selectionEnd!=null?target.value.slice(target.selectionStart,target.selectionEnd):'';const text=(fieldText||window.getSelection()?.toString())?.trim(),annotation=target.closest<HTMLElement>('[data-annotation-id]')?.dataset.annotationId;
  if(!text&&!annotation&&!target.closest('[data-context-file]'))return;e.preventDefault();const d=docsRef.current[path];if(d)setContext({x:e.clientX,y:e.clientY,file:d.preview.file,excerpt:text||undefined,annotationId:annotation});else run(async()=>setContext({x:e.clientX,y:e.clientY,file:await api('stat',{path}),excerpt:text||undefined,annotationId:annotation}));
 }

 function toggleDir(p:string){setExpanded(old=>{const n=new Set(old);n.has(p)?n.delete(p):n.add(p);return n;});}
 function locate(path:string){setTreeView('directory');setLeftSection('workspace');setSection('workspace');const parts=parentPath(path).split('/');setExpanded(old=>{const n=new Set(old);for(let i=0;i<parts.length;i++)n.add(parts.slice(0,i+1).join('/'));return n;});setSelected(path);setTimeout(()=>document.querySelector<HTMLElement>('[data-filepath="'+CSS.escape(path)+'"]')?.scrollIntoView({block:'nearest'}),120);}
 function treeRows(parent='',depth=0):React.ReactNode{
  const items=tree[parent]??[];
  return items.map(f=><div key={f.path}><FileTreeRow path={f.path} name={f.name} depth={depth} folder={f.type==='directory'} selected={f.type==='file'&&selected===f.path} expanded={expanded.has(f.path)} onToggle={()=>toggleDir(f.path)} className={treeDrop===f.path?'folder-drop-target':''} draggable={f.type==='file'} onDragStart={e=>{if(f.type==='file')dragFile(f.path,'tree',e.dataTransfer);}} onDragEnd={()=>{endWorkspaceDrag();setTreeDrop(null);}} {...(f.type==='directory'?folderDropHandlers(f.path):{})} title={f.path} onClick={()=>{if(f.type==='directory'){toggleDir(f.path);}else run(()=>openFile(f.path));}} onDoubleClick={()=>{if(f.type==='file')run(()=>openFile(f.path,undefined,true));}} onKeyDown={e=>{if(e.shiftKey&&e.key==='F10'){e.preventDefault();const r=e.currentTarget.getBoundingClientRect();setContext({x:r.left+40,y:r.top+30,file:f});}}} onContextMenu={e=>{e.preventDefault();if(f.type==='file')setSelected(f.path);setContext({x:e.clientX,y:e.clientY,file:f});}}>{f.category?<span className="tree-tag" title={f.category}>{f.kind||f.category}</span>:null}{f.type==='file'&&f.access.indexExcluded?<span className="tree-tag">未索引</span>:null}</FileTreeRow>{f.type==='directory'?<TreeBranch open={expanded.has(f.path)} loaded={tree[f.path]!==undefined}>{treeRows(f.path,depth+1)}{treeNext[f.path]!==undefined?<button onClick={()=>run(()=>loadMore(f.path))}>加载更多</button>:null}</TreeBranch>:null}</div>);
 }
 function reader(doc:Doc|undefined,paneId:string){
  if(!doc)return <NoticeEmpty title="打开一份资料开始阅读" description={'从文件树选择文件'+(shortcuts.quickOpen?'，或按 '+shortcuts.quickOpen+' 快速打开。':'。')}><button className="primary" onClick={()=>operation('create')}>新建笔记</button></NoticeEmpty>;
  if(doc.blocked)return <NoticeEmpty title="此资料目前不可访问" description="浏览权限已改变；未保存的编辑仍保留，恢复权限后可以继续。"/>;
  if(doc.missing)return <NoticeEmpty title="找不到这个文件" description="标签和草稿已保留。文件可能在其它应用中被移动。"><button onClick={()=>showDialog({type:'quick'})}>重新定位</button></NoticeEmpty>;
  const p=doc.preview,pane=panesRef.current.find(pane=>pane.id===paneId),editable=columnEditing(pane,doc.path,p.kind,p.file.access.canEdit,doc.mode);
  if(p.kind==='docx'||p.kind==='xlsx')return <Suspense fallback={<div className="loading">正在加载文档编辑器…</div>}><Office key={doc.path+':'+p.originalKey} sourceKey={p.originalKey!} path={doc.path} kind={p.kind} url={p.resourceUrl!} value={doc.text} editable={editable} onChange={text=>editDoc(doc.path,text,paneId)} register={registerExport}/></Suspense>;
  if(p.kind==='csv')return <Suspense fallback={<div className="loading">正在加载表格…</div>}><CSV key={doc.path} value={doc.text} editable={editable} onChange={text=>editDoc(doc.path,text,paneId)}/></Suspense>;
  if(p.kind==='text'||p.kind==='markdown'&&markdownView(pane,doc.path,doc.mode)==='source')return <Suspense fallback={<div className="loading">正在加载编辑器…</div>}><Editor key={doc.path} value={doc.text} editable={editable} onChange={text=>editDoc(doc.path,text,paneId)} path={doc.path}/></Suspense>;
  if(p.kind==='markdown')return <article className="document-scroll" data-preview-content="document"><Markdown doc={doc} onOpen={p=>run(()=>openFile(p,undefined,true))} onExternal={url=>run(()=>api('openExternal',{url}))}/></article>;
  if(p.kind==='pdf')return <Suspense fallback={<div className="loading">正在加载 PDF…</div>}><Pdf key={doc.path} url={p.resourceUrl!}/></Suspense>;
  if(p.kind==='image')return <ImagePreview src={p.resourceUrl!} alt={p.file.name}/>;
  if(p.kind==='audio'||p.kind==='video')return <div className="media-preview"><FileIcon file={p.file} size={42}/><h2>{p.file.name}</h2><p>{bytes(p.file.size)} · 原件预览</p>{p.kind==='audio'?<audio controls src={p.resourceUrl}/>:<video controls src={p.resourceUrl}/>}</div>;
  return <NoticeEmpty title={p.file.name} description={p.readOnlyReason??'此格式使用系统默认应用查看。'}><button className="primary" onClick={()=>run(()=>api('path',{path:doc.path,action:'open'}))}><ExternalLink size={16}/>用默认应用打开</button><button onClick={()=>run(()=>api('path',{path:doc.path,action:'reveal'}))}>打开所在文件夹</button></NoticeEmpty>;
 }
 function paneView(p:Pane,drag:TabDragHandlers){
  const d=docs[p.active],canEdit=!!d?.preview.file.access.canEdit&&!d.missing&&!d.blocked,editing=!!d&&columnEditing(p,d.path,d.preview.kind,canEdit,d.mode);return <section key={p.id} data-motion-layout="" data-motion-surface={paneMotion(p.id)} style={{viewTransitionName:paneMotion(p.id)}} data-document-path={p.active} className={'document-pane '+(p.id===activePane?'focused':'')} onPointerDown={()=>setActivePane(p.id)} aria-label={'文件预览栏 '+(panes.findIndex(x=>x.id===p.id)+1)}>
   <div className="tab-strip">
    <div className="tab-list" role="tablist" aria-label="文档标签">{p.tabs.map(t=><div key={t.path} data-tab-path={t.path} onContextMenu={e=>tabContext(e,t.path)} draggable onDragStart={e=>drag.onDragStart(e,{paneId:p.id,path:t.path})} onDragEnd={drag.onDragEnd} className={'document-tab '+(p.active===t.path?'active':'')+(!t.pinned?' temporary':'')}>
     <button role="tab" aria-selected={p.active===t.path} title={t.path} onClick={()=>run(()=>openFile(t.path,p.id,t.pinned))} onDoubleClick={()=>setPanes(ps=>ps.map(x=>x.id===p.id?{...x,tabs:x.tabs.map(a=>a.path===t.path?{...a,pinned:true}:a)}:x))}><FileIcon file={{path:t.path,type:'file'}} size={16}/><span>{fileName(t.path)}{docs[t.path]?.dirty?' •':''}</span></button><button aria-label={'关闭 '+fileName(t.path)} onClick={()=>closeTab(p.id,t.path)}><X size={13}/></button>
    </div>)}</div>
    <div className="pane-actions">{p.manualEmpty&&!p.tabs.length?<IconButton label="关闭空白预览栏" onClick={()=>{const widths=renderedPaneWidths();viewChange(()=>workspace.closeEmpty(p.id,widths),{kind:'layout'});}}><X size={15}/></IconButton>:null}<IconButton label="新建标签" onClick={()=>{setActivePane(p.id);setQuickQuery('');showDialog({type:'quick',paneId:p.id});}}><Plus size={16}/></IconButton><span className="new-pane-action" data-new-pane="true"><IconButton label="新建预览栏" disabled={panes.length>=MAX_PANES} onClick={()=>viewChange(()=>workspace.add(p.id),{kind:'layout'})}><Columns2 size={16}/></IconButton></span></div>
   </div>
   {d&&!d.blocked&&d.preview.kind!=='pdf'?<><div className="path-row"><button className="breadcrumb" title={d.path} onClick={()=>locate(d.path)}>{d.path.split('/').join(' / ')}</button><IconButton label="复制当前文件路径" onClick={()=>run(()=>api('path',{path:d.path,action:'copy'}))}><Copy size={16}/></IconButton>{d.preview.file.access.canEdit?<button className="save-button primary" disabled={connection.state!=='ready'} onClick={()=>run(()=>saveDoc(d.path))}>保存</button>:null}</div><div className="edit-control-row"><span>允许编辑</span><EditSwitch checked={editing} disabled={!canEdit} title={canEdit?(editing?'关闭编辑，锁定此栏':'开启此栏编辑'):(d?.preview.file.access.reasons.join('；')||'此格式只读')} onChange={checked=>setPanes(ps=>ps.map(pane=>pane.id===p.id?setColumnEditing(pane,d.path,d.preview.kind,checked):pane))}/></div><div className="editor-tools"><span className="muted">{canEdit?(editing?'可编辑':'编辑已锁定'):'只读预览'}</span><div className="spacer"/><IconButton label="用默认应用打开" onClick={()=>run(()=>api('path',{path:d.path,action:'open'}))}><ExternalLink size={16}/></IconButton><IconButton label="文档大纲" onClick={()=>showRight(true,'outline')}><List size={17}/></IconButton><IconButton label="右侧分屏打开" disabled={panes.length>=MAX_PANES} onClick={()=>run(()=>splitFile(d.path))}><Columns2 size={17}/></IconButton><IconButton label="文件操作菜单" onClick={e=>{const r=e.currentTarget.getBoundingClientRect();setContext({x:r.left,y:r.bottom+4,file:d.preview.file,anchor:e.currentTarget});}}><MoreHorizontal size={18}/></IconButton></div></>:null}
   {d?.external?<div className="inline-warning">磁盘版本已变化。保存时将核对版本，草稿已保留。</div>:null}<PreviewZoom documentKey={d?.path??p.id} native={d?.preview.kind==='pdf'} disabled={!d||['audio','video','unsupported'].includes(d.preview.kind)}>{!d&&p.active?<div className="loading">正在打开文档…</div>:reader(d,p.id)}</PreviewZoom>
  </section>;
 }
 function pageContent(view=section,compact=false){
  const section=view;
  const title=nav.find(([id])=>id===section)?.[1]??'打开你的知识库';
  if(section==='inbox')return <div className="full-page" {...motionSurface('inbox')}>{pageHeading('收件箱','inbox')}{inboxContent()}</div>;
  if(section==='trash')return <div className="full-page" {...motionSurface('trash')}>{pageHeading('回收站','trash')}{trashContent()}</div>;
  if(section==='settings')return <div className="full-page" {...motionSurface('settings')}>{pageHeading('设置','settings')}<p className="subtitle">客户端偏好与库级策略分别管理。</p><h2>外观</h2><div className="theme-options"><ThemeToggle theme={effectiveTheme} onToggle={()=>run(()=>toggleTheme())}/></div><PalettePicker value={palette} mode={effectiveTheme} onChange={choosePalette}/><label className="setting-row"><span><strong>自动恢复上次打开的标签</strong><small>布局和主题保存在客户端本地。</small></span><input type="checkbox" role="switch" checked={restoreTabs} onChange={e=>{setRestoreTabs(e.target.checked);run(()=>api('preferences',{restoreTabs:e.target.checked}));}}/></label><label className="setting-row"><span><strong>保留未保存草稿</strong><small>断连或关闭窗口时保留输入；关闭前仍会提示。</small></span><input type="checkbox" role="switch" checked={keepDrafts} onChange={e=>{setKeepDrafts(e.target.checked);run(()=>api('preferences',{keepDrafts:e.target.checked}));}}/></label><h2>版本与迁移</h2><p>原件保留原位，分类与检索写入索引层。先预览文件范围，再确认迁移。</p><button onClick={()=>showDialog({type:'upgrades',title:'迁移到索引架构'})}>迁移到索引架构</button><h2>隐私与索引</h2><p>排除索引不隐藏资料。本人浏览、模型读取与编辑权限分别控制。</p><Banner>可打开隔离示例库，或已授权并完成迁移的真实知识库。文件与双层索引由共库服务管理；聊天和资料整理需要 DSH 在线。</Banner><div className="row-actions"><button onClick={()=>run(async()=>{const r=await api('policy');showDialog({type:'info',title:'当前索引策略',text:JSON.stringify(r.index,null,2)});})}>查看索引策略</button><button onClick={()=>run(async()=>{const c=await api('diagnostics');showDialog({type:'info',title:'连接与授权',text:'候选服务：'+c.service.state+'\nDSH：'+(c.dshConnected?'已连接':'离线')+'\n单一写入服务，凭据保留在主进程。\n运行数据：'+c.dataDir});})}>服务与授权</button></div><ShortcutsSettings bindings={shortcuts} onSave={saveShortcuts}/></div>;
  if(section==='search')return <div className="full-page" {...motionSurface('search')}>{pageHeading('搜索知识库','search')}<p className="subtitle">全文模式可输入 标签:讲义、分类:学习与课程 或 学科:数学 列出原件。空格后加关键词可在范围内查正文。</p><Field label="搜索" value={query} onChange={setQuery} placeholder="输入关键词"/><div className="row-actions"><button aria-pressed={searchMode==='fulltext'} className={searchMode==='fulltext'?'primary':''} onClick={()=>setSearchMode('fulltext')}>全文 + 向量</button><button aria-pressed={searchMode==='name'} className={searchMode==='name'?'primary':''} onClick={()=>setSearchMode('name')}>文件名与路径</button></div>
   {pageInfo.note?<p className="muted">{pageInfo.note}</p>:null}
   {searching?<p>正在搜索…</p>:results.length?results.map((f:any)=><div key={f.path} style={{display:'flex',alignItems:'center',gap:8}}><button className="result-row" style={{minWidth:0}} onClick={()=>run(()=>openFile(f.path,undefined,true))}><FileIcon file={f}/><span><strong>{f.name}</strong><small>{f.path}</small><small>{f.snippet}</small></span><ChevronRight size={17}/></button>
    {searchMode==='fulltext'?<button style={{flexShrink:0}} onClick={()=>setQuery('关联:"'+f.path+'"')}>查看关联</button>:null}</div>):<NoticeEmpty title={query?'没有找到匹配资料':'搜索你的本地资料'} description="排除索引的文件仍可通过文件名与路径找到。"/>}
   {pages.length>1||pageInfo.next!==undefined?<div className="row-actions">
    <button disabled={searching||pages.length===1} onClick={()=>setPages(p=>p.slice(0,-1))}>上一页</button>第 {pages.length} 页
    <button disabled={searching||pageInfo.next===undefined} onClick={()=>setPages(p=>[...p,pageInfo.next!])}>下一页</button>
   </div>:null}</div>;
  if(section==='home')return <div className="full-page"><h1>打开你的知识库</h1><p className="subtitle">打开已有知识库，或选择空文件夹启用新库。也可创建示例资料库试用。</p>{rows.map(r=><button className="result-row" key={r.root} onClick={()=>run(async()=>{await switchLibrary(()=>api('openLibrary',{root:r.root}));})}><Folder size={20}/><span><strong>{r.name}</strong><small>{r.root}</small></span><ChevronRight size={17}/></button>)}<div className="row-actions"><button className="primary" onClick={()=>run(async()=>{await switchLibrary(()=>api('chooseLibrary'));})}>打开知识库</button><button onClick={()=>{setFormName('新的示例资料库');showDialog({type:'library'});}}>新建示例资料库</button><button onClick={()=>selectSection('workspace')}>返回工作区</button></div></div>;
  if(section==='graph')return <div className="full-page full-relations" {...motionSurface('relation')}>{pageHeading('关系网络','relation')}<RelationSurface key={connection.library?.instanceId} library={connection.library} focus={relationCenter??activePath} onPreview={previewRelation}/></div>;
  if(section==='backups'||section==='tasks')return <div className="full-page" {...motionSurface(section)}>{pageHeading(title,section)}<ActivityPanel kind={section} onRestore={plan=>showDialog({type:'backupRestore',plan})}/></div>;
  return <NoticeEmpty title="请选择一份资料"/>;
 }
 async function chooseImport(){const files=await api('importChoose');if(!files.length)return;setFormParent('90-收件箱');showDialog({type:'import',files});}
 async function setIndexPolicy(paths:string[],excluded:boolean){
  if(Object.values(docsRef.current).some(d=>d.dirty))throw Error('请先保存未保存的文档，再调整索引；关联原件和归档笔记的位置可能一同变化。');
  const policy=await api('policy'),result=await api('policy',{paths,excluded,expectedRevision:policy.index.revision});
  const mapping:Record<string,string>=result.mapping??{},resolve=(p:string)=>mapping[p]??p,opened=[...new Set(panesRef.current.flatMap(p=>p.tabs.map(t=>resolve(t.path))))];
  setPanes(ps=>ps.map(p=>({...p,active:resolve(p.active),tabs:[...new Map(p.tabs.map(t=>[resolve(t.path),{...t,path:resolve(t.path)}])).values()],markdownModes:Object.fromEntries(Object.entries(p.markdownModes??{}).map(([path,mode])=>[resolve(path),mode]))})));
  setSelected(p=>resolve(p));setDocs({});docsRef.current={};await Promise.all(opened.map(path=>loadDoc(path,true)));await refreshTree();notify(excluded?'已排除索引，并同步关联资料':'已允许索引；待整理资料归档后生效');
 }
 function inboxContent(){return <InboxView onOpen={path=>{closeTool('inbox');run(()=>openFile(path));}} onArchive={file=>operation('move',file)} onImport={()=>run(chooseImport)} onIndex={setIndexPolicy}/>;}
 function trashContent(){return <TrashView onRestore={file=>{setFormName(fileName(file.path));setFormParent(parentPath(file.path));setFormKind('restore');showDialog({type:'operation',operation:'restore',file});}} onPurge={file=>{setFormKind('purge');showDialog({type:'operation',operation:'purge',file});}}/>;}
 const sidebarDoc=active;
 const [pinnedInspector,setPinnedInspector]=useState<string|null>(null);const inspectedDoc=(pinnedInspector?docs[pinnedInspector]:sidebarDoc)??sidebarDoc;const detailDoc=inspectedDoc?.blocked?undefined:inspectedDoc;
 const headingList=useMemo(()=>detailDoc?.text.split('\n').filter(l=>/^#{1,6} /.test(l)).map(l=>l.replace(/^#+ /,''))??[],[detailDoc?.text]);
 async function createOfficeFile(){
  const ext=dialog?.type==='binaryCopy'?fileName(dialog.path).split('.').at(-1):dialog?.kind;
  const filename=createdFileName(formName,ext),destination=[formParent.trim(),filename].filter(Boolean).join('/');setFormName(filename);let data:Uint8Array;
  if(dialog?.type==='binaryCopy'){data=exportDocument(dialog.path);if(!data)throw Error('原文档编辑器尚未加载');}
  else if(dialog?.kind==='csv')data=textBytes('名称,内容\r\n新的条目,\r\n',true);
  else data=(await import('./office-formats')).newOffice(dialog!.kind);
  const result=await api('fileSaveCopy',{destination,stageId:await stageFile(destination,data),requestId:crypto.randomUUID()});closeDialog();await refreshTree();await openFile(result.path,undefined,true);notify('文件已保存到 '+result.path);
 }
 function newOfficeDialog(kind:'docx'|'xlsx'|'csv'){setFormName(kind==='docx'?'新的文档.docx':kind==='xlsx'?'新的表格.xlsx':'新的表格.csv');setFormParent(active?parentPath(active.path):'20-知识笔记');showDialog({type:'fileCreate',title:kind==='docx'?'新建 Word 文档':'新建表格',kind});}
 const appMenus:AppMenu[]=[
  {id:'file',label:'文件(F)',items:[
   {label:'新建笔记',action:()=>operation('create')},
   {label:'新建 Word 文档',action:()=>newOfficeDialog('docx')},
   {label:'新建 Excel 表格',action:()=>newOfficeDialog('xlsx')},
   {label:'新建 CSV 表格',action:()=>newOfficeDialog('csv')},
   {label:'导入资料',action:()=>run(chooseImport)},
   {label:'打开或切换知识库',action:()=>togglePopup('library')},
   {label:'保存当前文档',shortcut:shortcuts.save||undefined,disabled:!active?.preview.file.access.canEdit,action:()=>run(()=>saveDoc(activePath))},
  ]},
  {id:'edit',label:'编辑(E)',items:[
   {label:'编辑当前文件',disabled:!active?.preview.file.access.canEdit,action:()=>{setSection('workspace');setPanes(ps=>ps.map(p=>p.id===activePane?setColumnEditing(p,activePath,active!.preview.kind,true):p));}},
   {label:'查找文本内容',shortcut:shortcuts.find||undefined,disabled:!active?.preview.file.access.canEdit||!['markdown','text'].includes(active?.preview.kind??''),action:findCurrent},
  ]},
  {id:'view',label:'视图(V)',items:[
   {label:'切换文件栏',action:()=>showLeft(!leftOpen)},
   {label:'切换右侧栏',action:()=>showRight(!rightOpen)},
   {label:'外观与主题',action:()=>selectSection('settings')},
   {label:'打开 DSH 聊天',shortcut:shortcuts.dsh||undefined,action:openDsh},
  ]},
  {id:'window',label:'窗口(W)',items:[
   {label:'新建预览栏',disabled:panes.length>=MAX_PANES,action:()=>{viewChange(()=>{setSection('workspace');workspace.add();},{kind:'layout'});}},
   {label:'单栏预览 · 合并全部标签',action:()=>{viewChange(()=>{setSection('workspace');workspace.count(1);},{kind:'layout'});}},
   {label:'两栏并排',action:()=>{viewChange(()=>{setSection('workspace');workspace.count(2);},{kind:'layout'});}},
   {label:'三栏并排',action:()=>{viewChange(()=>{setSection('workspace');workspace.count(3);},{kind:'layout'});}},
   {label:'四栏并排',action:()=>{viewChange(()=>{setSection('workspace');workspace.count(4);},{kind:'layout'});}},
   {label:'均分预览栏宽度',action:workspace.equalize},
   {label:'当前文件在新栏打开',disabled:panes.length>=MAX_PANES||!activePath,action:()=>run(()=>splitFile(activePath))},
   {label:'快速打开',shortcut:shortcuts.quickOpen||undefined,action:()=>{setQuickQuery('');showDialog({type:'quick'});}},
  ]},
  {id:'help',label:'帮助(H)',items:[...(['about','updates','feedback','status','changelog'] as HelpTopic[]).map(topic=>({label:helpTitles[topic],action:()=>showDialog({type:'help',topic,title:helpTitles[topic]})})),{label:'共库连接与双层索引',action:()=>showDialog({type:'services',title:'共库连接与双层索引'})},{label:'自定义快捷键',action:()=>showDialog({type:'shortcuts',title:'自定义快捷键'})},{label:'快捷键与候选版说明',action:()=>showDialog({type:'info',title:'知识工作台 · 阶段三',text:(shortcuts.quickOpen||'未设置')+' 快速打开\n'+(shortcuts.save||'未设置')+' 保存\n'+(shortcuts.dsh||'未设置')+' 打开 DSH\n'+(shortcuts.rename||'未设置')+' 重命名\n\n可在设置中自定义快捷键。最多四个预览栏，拖动标签可拆栏或合并。仅可打开示例库或已明确授权并完成共库迁移的真实库。'})}]},
 ];
 function sidebarContent(){return <>
  <div className="explorer-heading"><h2>{leftSection==='workspace'?'文件':nav.find(([id])=>id===leftSection)?.[1]}</h2>{leftSection==='workspace'?<><IconButton label="新建笔记" onClick={()=>operation('create')}><FilePlus size={17}/></IconButton><IconButton label="新建文件夹" onClick={()=>operation('mkdir')}><FolderPlus size={17}/></IconButton><IconButton label="文件排序" active={popup==='sort'||fileSort!=='name-asc'} onClick={()=>togglePopup('sort')}><ArrowDownAZ size={17}/></IconButton></>:<IconButton label="返回文件树" onClick={()=>selectSection('workspace')}><Folder size={17}/></IconButton>}<IconButton label="收起文件栏" onClick={()=>showLeft(false)}><ChevronsLeft size={17}/></IconButton></div>
  <div className="tree-workspace" hidden={leftSection!=='workspace'}><div className="row-actions tree-view-switch" role="group" aria-label="文件浏览方式">{(['categories','directory'] as const).map(mode=><button key={mode} aria-pressed={treeView===mode} onClick={()=>{setTreeView(mode);localStorage.setItem('kb-file-tree-view',mode);}}>{mode==='categories'?'原件分类':'文件目录'}</button>)}</div><div className="tree-mode" hidden={treeView!=='categories'}><OriginalCategories enabled={leftOpen&&leftSection==='workspace'&&treeView==='categories'} library={connection.library} name={connection.name} selected={selected} onOpen={(path,pinned)=>run(()=>openFile(path,undefined,pinned))} onDragFile={(path,data)=>dragFile(path,'tree',data)} onDragEnd={()=>{endWorkspaceDrag();setTreeDrop(null);}} onMigrate={()=>showDialog({type:'upgrades',title:'迁移到索引架构'})}/></div><div hidden={treeView!=='directory'} className="tree-mode"><div className="file-tree" role="tree" aria-label="知识库文件树"><FileTreeRow path="" name={connection.name} depth={0} root folder expanded={expanded.has('')} onToggle={()=>toggleDir('')} className={treeDrop===''?'folder-drop-target':''} {...folderDropHandlers('')} onClick={()=>toggleDir('')}/>{treeError?<button className="tree-error" onClick={()=>run(()=>refreshTree())}>{treeError} · 重试</button>:null}{expanded.has('')?<>{treeRows()}{treeNext['']!==undefined?<button onClick={()=>run(()=>loadMore(''))}>加载更多</button>:null}</>:null}</div></div></div>{leftSection!=='workspace'?<div className="sidebar-page">{pageContent(leftSection,true)}</div>:null}
 </>;}
 function popupContent(){
  if(popup==='search')return <GlobalSearch key={connection.library?.instanceId} placement={searchPlacement} initialQuery={query} onQueryChange={setQuery} focusRequest={searchFocus} onDragFile={(file,transfer)=>dragFile(file.path,'search',transfer)} initialLayout={toolLayouts.current.search??{left:64,top:90,width:440,height:400}} onLayoutChange={layout=>{toolLayouts.current.search=layout;}} zIndex={toolWindowZ(toolOrder,'search')} onActivate={()=>bringTool('search')} onClose={()=>setPopup(null)} onOpen={path=>run(()=>openFile(path))} onAdvanced={value=>{setQuery(value);setSearchMode('fulltext');enterFull('search');}}/>;
  if(popup==='sort')return <Popover zIndex={toolWindowZ(toolOrder,'sort')} onActivate={()=>bringTool('sort')} label="文件排序" anchor='.explorer-heading [aria-label="文件排序"]' width={276} onClose={()=>setPopup(null)}><div className="popover-heading"><strong>排序方式</strong></div><div role="radiogroup" aria-label="文件排序方式">{[['name-asc','名称 · A → Z'],['name-desc','名称 · Z → A'],['modified-desc','修改时间 · 最新优先'],['modified-asc','修改时间 · 最早优先']].map(([value,label])=><button key={value} role="radio" aria-checked={fileSort===value} className="popover-menu-item" onClick={()=>{setFileSort(value);setPopup(null);}}><span>{label}</span>{fileSort===value?<Check size={15}/>:null}</button>)}</div><p className="popover-note">文件夹优先；按整个目录排序后分页。</p></Popover>;
  if(popup==='library')return <Popover zIndex={toolWindowZ(toolOrder,'library')} onActivate={()=>bringTool('library')} label="资料库设置" anchor=".library-footer>button" above width={340} onClose={()=>setPopup(null)}><div className="popover-heading"><strong>{connection.name}</strong><span className="muted">资料库设置</span></div><p className="popover-path">{connection.root}</p><div className="popover-library-list">{libraries.map(r=><div className="library-entry-row" key={r.root}><button className="popover-menu-item" disabled={r.root===connection.root} onClick={()=>run(()=>switchLibrary(()=>api('openLibrary',{root:r.root})))}><Folder size={16}/><span>{r.name}</span>{r.protected?<small>插件知识库</small>:r.root===connection.root?<small>当前</small>:null}</button>{!r.protected?<IconButton label={'移除知识库 '+r.name} onClick={()=>run(async()=>{for(const d of Object.values(docsRef.current).filter(d=>d.dirty))await api('drafts',{path:d.path,text:d.text,revision:d.revision});const result=await api('removeLibrary',{root:r.root});if(result.cancelled)return;if(result.active)location.reload();else setLibraries(await api('libraries'));})}><Trash2 size={15}/></IconButton>:null}</div>)}</div><button className="popover-menu-item" onClick={()=>run(()=>switchLibrary(()=>api('chooseLibrary')))}><FolderOpen size={16}/>打开其他资料库</button><button className="popover-menu-item" onClick={()=>{setFormName('新的示例资料库');showDialog({type:'library'});}}><Plus size={16}/>新建示例资料库</button><div className="divider"/><button className="popover-menu-item" onClick={()=>run(async()=>{const p=await api('policy');showDialog({type:'info',title:'资料库索引与隐私',text:JSON.stringify(p.index,null,2)});})}>索引与隐私设置</button><button className="popover-menu-item" onClick={()=>selectSection('backups')}>备份与恢复</button><button className="popover-menu-item" onClick={()=>selectSection('tasks')}>任务与记录</button></Popover>;
  if(popup==='settings')return <Popover zIndex={toolWindowZ(toolOrder,'settings')} onActivate={()=>bringTool('settings')} label="快捷设置" anchor='.rail [aria-label="设置"]' above width={320} onClose={()=>setPopup(null)}><div className="popover-heading"><strong>外观与偏好</strong></div><div className="theme-options"><ThemeToggle theme={effectiveTheme} onToggle={()=>run(()=>toggleTheme())}/></div><PalettePicker compact value={palette} mode={effectiveTheme} onChange={choosePalette}/><label className="compact-preference"><span>恢复上次标签与布局</span><input type="checkbox" checked={restoreTabs} onChange={e=>{setRestoreTabs(e.target.checked);run(()=>api('preferences',{restoreTabs:e.target.checked}));}}/></label><label className="compact-preference"><span>保留未保存草稿</span><input type="checkbox" checked={keepDrafts} onChange={e=>{setKeepDrafts(e.target.checked);run(()=>api('preferences',{keepDrafts:e.target.checked}));}}/></label><button className="popover-menu-item" onClick={()=>showDialog({type:'services',title:'共库连接与双层索引'})}>共库连接与双层索引</button><button className="popover-menu-item" onClick={()=>showDialog({type:'upgrades',title:'迁移到索引架构'})}>迁移到索引架构</button><button className="popover-menu-item" onClick={()=>showDialog({type:'management',title:'知识管理工具'})}>记忆、阅读与处理流程</button><button className="popover-menu-item" onClick={()=>showDialog({type:'shortcuts',title:'自定义快捷键'})}>自定义快捷键</button><button className="popover-footer-action" onClick={()=>selectSection('settings')}>打开完整设置 <ChevronRight size={15}/></button></Popover>;
  return null;
 }
 return <div className="app" onContextMenu={selectedContext} style={{'--left-width':sizes.left+'px','--right-width':sizes.right+'px'} as CSSProperties}>
  <header className="app-titlebar"><BookOpen className="brand-icon" size={22}/><strong>知识工作台</strong><MenuBar menus={appMenus}/><div className="spacer"/><button className="quick-trigger" onClick={()=>{setQuickQuery('');showDialog({type:'quick'});}}><Search size={17}/><span>快速打开 {shortcuts.quickOpen}</span></button><button className={'dsh-global '+(rightOpen&&rightTab==='dsh'?'primary':'')} onClick={openDsh}><MessageSquare size={16}/>DSH 聊天</button><IconButton label="切换右侧栏" active={rightOpen} onClick={()=>showRight(!rightOpen)}><Columns2 size={18}/></IconButton><div className="window-actions"><IconButton label="最小化" onClick={()=>run(()=>api('window',{action:'minimize'}))}><Minus size={15}/></IconButton><IconButton label="最大化或还原" onClick={()=>run(()=>api('window',{action:'maximize'}))}><Square size={13}/></IconButton><IconButton label="关闭窗口" onClick={()=>{if(Object.values(docs).some(d=>d.dirty))showDialog({type:'unsaved',window:true});else run(()=>api('window',{action:'close'}));}}><X size={16}/></IconButton></div></header>
  {startupError?<div className="connection-banner"><span>{startupError}</span><button onClick={()=>run(async()=>{await api('reconnect');location.reload();})}>重试连接</button></div>:connection.state!=='ready'?<div className="connection-banner"><span>{connection.state==='connecting'?'正在连接本地服务…':'连接已中断，草稿保留；写入暂不可用。'}</span><button onClick={()=>run(async()=>{const c=await api('reconnect');setConnection(c);setStartupError('');await refreshTree();})}>重新连接</button></div>:null}
  <div className={'workspace-shell '+(!leftOpen?'left-collapsed':'')+(!rightOpen?' right-collapsed':'')}>
   <nav className="rail" aria-label="主导航"><IconButton label="文件工作区" active={section==='workspace'&&leftSection==='workspace'} onClick={()=>selectSection('workspace')}><FileText size={19}/></IconButton><IconButton label="搜索" active={popup==='search'||section==='search'} onClick={()=>togglePopup('search')}><Search size={20}/></IconButton><IconButton label="收件箱" active={inboxOpen||section==='inbox'} onClick={()=>selectSection('inbox')}><InboxIcon size={20}/></IconButton><IconButton label="关系图" active={relationOpen||section==='graph'} onClick={()=>selectSection('graph')}><Network size={20}/></IconButton><IconButton label="回收站" active={trashOpen||section==='trash'} onClick={()=>selectSection('trash')}><Trash2 size={19}/></IconButton><IconButton label="备份与恢复" active={toolOrder.includes('backups')||section==='backups'} onClick={()=>selectSection('backups')}><Archive size={19}/></IconButton><IconButton label="打开 DSH 聊天" active={rightOpen&&rightTab==='dsh'} onClick={openDsh}><MessageSquare size={20}/></IconButton><div className="spacer"/><IconButton label="设置" active={popup==='settings'||section==='settings'} onClick={()=>togglePopup('settings')}><Settings size={20}/></IconButton></nav>
   <aside className="file-explorer" data-motion-surface="kb-explorer" hidden={!leftOpen} style={{viewTransitionName:'kb-explorer',display:leftOpen?undefined:'none'}}>{sidebarContent()}<div className="library-footer"><button aria-label="资料库设置" aria-expanded={popup==='library'} onClick={()=>togglePopup('library')}><Archive size={16}/>{connection.name}</button><span title={connection.root}>{connection.root}</span></div><div className="left-resize"><Resizer label="调整文件栏宽度" value={sizes.left} onPreview={(n,el)=>el.closest<HTMLElement>('.app')!.style.setProperty('--left-width',n+'px')} onChange={setLeftWidth} min={220} max={sizes.leftMax}/></div></aside>{!leftOpen?<button className="restore-left" aria-label="展开文件栏" onClick={()=>showLeft(true)}><PanelLeft size={17}/></button>:null}
   <main className="workspace-center" data-motion-surface="kb-workspace" style={{viewTransitionName:'kb-workspace'}} onDragOver={e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();setDropActive(true);}}} onDragLeave={()=>setDropActive(false)} onDrop={e=>{if(!e.dataTransfer.files.length)return;e.preventDefault();setDropActive(false);run(async()=>{const reply=await window.kbDesktop.importDrop([...e.dataTransfer.files]);if(!reply.ok)throw Object.assign(Error(reply.error.message),{code:reply.error.code});if(reply.value.length){setFormParent('90-收件箱');showDialog({type:'import',files:reply.value});}});}}>{section==='workspace'?<WorkspaceArea onQuickOpen={()=>{setQuickQuery('');showDialog({type:'quick'});}} panes={panes} renderPane={paneView} onDropTab={(drag,target)=>viewChange(()=>{workspace.drop(drag,target);setSelected(drag.path);},{kind:'layout'})} onOpenFile={(path,target)=>run(()=>dropFile(path,target))} onResize={workspace.resize} onLimit={()=>notify('最多四个预览栏，请拖到已有栏的中间合并标签')}/>:pageContent()}{dropActive?<div className="drop-target">松开以导入文件副本</div>:null}</main>
   {rightOpen?<><Resizer label="调整右侧栏宽度" value={sizes.right} onPreview={(n,el)=>el.closest<HTMLElement>('.app')!.style.setProperty('--right-width',n+'px')} onChange={n=>{setRightWidth(n);setRightExpanded(false);}} direction={-1} min={260} max={sizes.rightMax}/><aside className="inspector" data-motion-surface="kb-inspector" style={{viewTransitionName:'kb-inspector'}}><div className="inspector-tabs" role="tablist">{(['file','outline','dsh'] as const).map((t,i)=><button key={t} role="tab" aria-selected={rightTab===t} className={rightTab===t?'active':''} onClick={()=>setRightTab(t)}>{['文件','大纲','DSH'][i]}</button>)}<div className="inspector-actions" role="group" aria-label="右侧栏操作"><IconButton label={rightExpanded?'还原右侧栏宽度':'加宽右侧栏'} onClick={toggleRightSize}>{rightExpanded?<Minimize2 size={14}/>:<Maximize2 size={14}/>}</IconButton><IconButton label="收起右侧栏" onClick={()=>showRight(false)}><PanelRightClose size={16}/></IconButton></div></div><div className="inspector-body" ref={inspectorBody}>{rightTab==='dsh'?<DshSidebar onAddFile={addChatFile} contexts={chatContexts} onContexts={setChatContexts} key={connection.library?.instanceId} connection={connection} draft={chatDraft} onDraft={setChatDraft}/>:rightTab==='outline'?<div className="inspector-content"><div className="panel-heading"><strong>文档大纲</strong><IconButton label="固定当前大纲" active={!!pinnedInspector} onClick={()=>setPinnedInspector(p=>p?null:activePath)}><Pin size={16}/></IconButton></div>{headingList.length?headingList.map((h,i)=><button key={i} className="outline-item" onClick={()=>{const article=document.querySelectorAll('.document-pane.focused .markdown h1,.document-pane.focused .markdown h2,.document-pane.focused .markdown h3');article[i]?.scrollIntoView({block:'start',behavior:'smooth'});}}>{h}</button>):<p className="muted">当前格式没有文档大纲。</p>}<button className="inspector-action" onClick={()=>selectSection('graph')}><Link size={16}/>反向链接与关系</button></div>:detailDoc?<div className="inspector-content"><div className="file-heading"><span className="file-tile"><FileIcon file={detailDoc.preview.file} size={23}/></span><span><strong>{fileName(detailDoc.path)}</strong><small>{formatLabel(detailDoc.preview)}</small></span></div><dl><dt>修改时间</dt><dd>{nowDate(detailDoc.preview.file.modifiedAt)}</dd><dt>大小</dt><dd>{bytes(detailDoc.preview.file.size)}</dd>{detailDoc.preview.file.category?<><dt>原件分类</dt><dd>{detailDoc.preview.file.category}</dd></>:null}</dl><label className="path-label">位置</label><div className="full-path">{connection.root?.replaceAll('\\','/')}/<br/>{detailDoc.path}</div>{[['复制路径',Copy,'copy'],['打开所在文件夹',FolderOpen,'reveal'],['用默认应用打开',ExternalLink,'open']].map(([label,Icon,action]:any)=><button className="inspector-action" key={action} onClick={()=>run(async()=>{await api('path',{path:detailDoc.path,action});if(action==='copy')notify('完整路径已复制');})}><Icon size={16}/>{label}</button>)}<button className="inspector-action" onClick={()=>locate(detailDoc.path)}><LocateFixed size={16}/>在文件树中定位</button><div className="divider"/><h4>当前文件预览</h4>{detailDoc.preview.kind==='markdown'?<div className="mini-preview"><Markdown doc={detailDoc} mini onOpen={p=>run(()=>openFile(p,undefined,true))} onExternal={url=>run(()=>api('openExternal',{url}))}/></div>:<p className="muted">原件已在文档区打开。</p>}{detailDoc.preview.file.access.indexExcluded?<p className="muted">未索引 · 可继续浏览和整理</p>:null}</div>:<NoticeEmpty title="选择一个文件"/>}</div></aside></>:<div className="restore-right" role="group" aria-label="展开右侧栏"><IconButton label="展开右侧栏" onClick={()=>showRight(true)}><PanelRightOpen size={17}/></IconButton><IconButton label="展开文件信息" onClick={()=>showRight(true,'file')}><FileText size={16}/></IconButton><IconButton label="展开文档大纲" onClick={()=>showRight(true,'outline')}><List size={16}/></IconButton><IconButton label="展开 DSH 聊天栏" onClick={openDsh}><MessageSquare size={16}/></IconButton></div>}
  </div>
  <footer className="statusbar"><Folder size={15}/><span>{activePath.split('/').join(' / ')}</span><div className="spacer"/><span>{['markdown','text','csv'].includes(active?.preview.kind??'')?'UTF-8':'原件'}</span><span>{active?.preview.kind??''}</span><span>{active?.dirty?(keepDrafts?'未保存 · 自动保留草稿':'未保存'):connection.state==='ready'?'本地资料已就绪':'连接中断'}</span><span>{connection.synthetic===false?'真实库 · 共库服务':'候选 · 虚构库'}</span></footer>
  {toast?<div role="status" className="toast">{toast}</div>:null}
  {context?<ContextMenu x={context.x} y={context.y} anchor={context.anchor} onClose={()=>setContext(null)}>{context.file.type==='file'?<><button role="menuitem" onClick={()=>{run(()=>addChatContext(context.file,context.excerpt,context.annotationId));setContext(null);}}><MessageSquare size={16}/>{context.annotationId?'添加注释到聊天':context.excerpt?'以注释添加到聊天':'添加文件到聊天'}</button><hr/></>:null}{context.file.type==='file'?<><button role="menuitem" onClick={()=>{run(()=>openFile(context.file.path,activeRef.current,true));setContext(null);}}><FileText size={16}/>在新标签页打开</button><button role="menuitem" disabled={panes.length>=MAX_PANES} onClick={()=>{run(()=>splitFile(context.file.path));setContext(null);}}><Columns2 size={16}/>在右侧分屏打开</button><hr/></>:null}<button role="menuitem" onClick={()=>{setFormParent(context.file.type==='directory'?context.file.path:parentPath(context.file.path));setFormName('新的笔记.md');setFormKind('create');showDialog({type:'operation',operation:'create'});setContext(null);}}><FilePlus size={16}/>新建笔记</button><button role="menuitem" onClick={()=>{run(()=>api('path',{path:context.file.path,action:'copy'}));notify('完整路径已复制');setContext(null);}}><Copy size={16}/>复制完整路径</button><button role="menuitem" onClick={()=>{run(()=>api('path',{path:context.file.path,action:'reveal'}));setContext(null);}}><FolderOpen size={16}/>打开所在文件夹</button><button role="menuitem" onClick={()=>{run(()=>api('path',{path:context.file.path,action:'open'}));setContext(null);}}><ExternalLink size={16}/>用默认应用打开</button><hr/><button role="menuitem" disabled={!context.file.access.canRename} onClick={()=>{operation('move',context.file);setContext(null);}}>重命名或移动…</button><button role="menuitem" disabled={!context.file.access.canTrash} className="danger-text" onClick={()=>{operation('trash',context.file);setContext(null);}}>移入回收站</button></ContextMenu>:null}
  {toolOrder.includes('relationPreview')&&relationPreview?<RelationPreview key={connection.library?.instanceId} onPreview={previewRelation} path={relationPreview} zIndex={toolWindowZ(toolOrder,'relationPreview')} onActivate={()=>bringTool('relationPreview')} initialLayout={toolLayouts.current.relationPreview??{left:Math.min((toolLayouts.current.relation?.left??70)+(toolLayouts.current.relation?.width??1100)+12,innerWidth-470),top:100,width:440,height:590}} onLayoutChange={layout=>{toolLayouts.current.relationPreview=layout;}} onClose={()=>closeTool('relationPreview')} onOpen={path=>run(()=>openFile(path))} onCenter={path=>{setRelationCenter(path);bringTool('relation');}} onChat={file=>run(()=>addChatContext(file))}/>:null}
  {(['backups','tasks'] as const).filter(k=>toolOrder.includes(k)).map(kind=><FloatingWindow key={kind} label={kind==='backups'?'备份与恢复浮窗':'任务与记录浮窗'} title={kind==='backups'?'备份与恢复':'任务与记录'} zIndex={toolWindowZ(toolOrder,kind)} onActivate={()=>bringTool(kind)} initialLayout={toolLayouts.current[kind]??{left:110,top:120,width:620,height:490}} onLayoutChange={layout=>{toolLayouts.current[kind]=layout;}} onClose={()=>closeTool(kind)} onFull={()=>enterFull(kind)} fullLabel={'进入完整'+(kind==='backups'?'备份与恢复':'任务与记录')+'界面'}><ActivityPanel kind={kind} onRestore={plan=>showDialog({type:'backupRestore',plan})}/></FloatingWindow>)}
  {relationOpen?<RelationWindow key={connection.library?.instanceId} library={connection.library} center={relationCenter??activePath} zIndex={toolWindowZ(toolOrder,'relation')} onActivate={()=>bringTool('relation')} initialLayout={toolLayouts.current.relation} onLayoutChange={layout=>{const previous=toolLayouts.current.relation;toolLayouts.current.relation=layout;if(previous?.width===layout.width&&previous?.height===layout.height)return;clearTimeout(relationSizeTimer.current);relationSizeTimer.current=setTimeout(()=>void api('preferences',{relationWindowSize:{width:layout.width,height:layout.height}}).catch(fail),350);}} onClose={()=>closeTool('relation')} onOpen={previewRelation} onFull={()=>enterFull('relation')}/>:null}{inboxOpen?<FloatingWindow label="收件箱浮窗" title="收件箱" icon={<InboxIcon size={17}/>} zIndex={toolWindowZ(toolOrder,'inbox')} onActivate={()=>bringTool('inbox')} initialLayout={toolLayouts.current.inbox??{left:112,top:180,width:540,height:440}} onLayoutChange={layout=>{toolLayouts.current.inbox=layout;}} onClose={()=>closeTool('inbox')} onFull={()=>enterFull('inbox')} fullLabel="进入完整收件箱界面">{inboxContent()}</FloatingWindow>:null}{trashOpen?<FloatingWindow label="回收站浮窗" title="回收站" zIndex={toolWindowZ(toolOrder,'trash')} onActivate={()=>bringTool('trash')} initialLayout={toolLayouts.current.trash??{left:144,top:180,width:540,height:440}} onLayoutChange={layout=>{toolLayouts.current.trash=layout;}} onClose={()=>closeTool('trash')} onFull={()=>enterFull('trash')} fullLabel="进入完整回收站界面">{trashContent()}</FloatingWindow>:null}{popupContent()}{dialog?<Modal instant={dialog.type==='quick'} key={dialog.type+(dialog.topic??'')} title={dialog.type==='quick'?'快速打开':dialog.type==='operation'?({create:'新建笔记',mkdir:'新建文件夹',move:'重命名与移动 · 影响预览',trash:'移入回收站',restore:'恢复回收站文件',purge:'确认永久删除'} as any)[formKind]:dialog.type==='officeConflict'?'文件已在另一处更新':dialog.type==='conflict'?'文件已在另一处更新':dialog.type==='unsaved'?'是否保留对文件的更改？':dialog.type==='drafts'?'恢复本地草稿':dialog.type==='library'?'新建示例资料库':dialog.type==='import'?'导入资料':dialog.type==='backupRestore'?'恢复预览':dialog.title??'提示'} onClose={()=>{if(!busy)closeDialog();}} suspended={popup==='search'||section==='search'} wide={dialog.type==='conflict'||dialog.type==='management'} sidecar={dialog.type==='operation'&&dialog.preview&&dialog.file?<OperationPreview key={dialog.operation+dialog.file.path} file={dialog.file} archived={['restore','purge'].includes(formKind)} onClose={()=>setDialog(d=>d?{...d,preview:false}:d)}/>:undefined}>
   {dialogError?<Banner error>{dialogError}</Banner>:null}
   {dialog.type==='quick'?<><p className="subtitle">{shortcuts.quickOpen||'快速打开'} · 文件名或路径 · Enter 打开，Esc 返回。</p><input autoFocus aria-label="快速打开查询" value={quickQuery} onChange={e=>setQuickQuery(e.target.value)} onKeyDown={e=>{if(e.key==='ArrowDown'){e.preventDefault();setQuickIndex(i=>Math.min(i+1,quickResults.length-1));}if(e.key==='ArrowUp'){e.preventDefault();setQuickIndex(i=>Math.max(0,i-1));}if(e.key==='Enter'&&!e.nativeEvent.isComposing&&quickResults[quickIndex]){run(()=>openFile(quickResults[quickIndex].path,dialog.paneId,true));closeDialog();}}}/><div className="quick-results">{quickResults.map((f,i)=><button key={f.path} className={'quick-result '+(i===quickIndex?'selected':'')} onClick={()=>{run(()=>openFile(f.path,dialog.paneId,true));closeDialog();}}><FileIcon file={f}/><span><strong>{f.name}</strong><small>{f.path}</small></span></button>)}</div></>:null}
   {dialog.type==='operation'?<><p className="subtitle">{dialog.file?.path??'在授权目录中创建，不覆盖同名资料。'}</p>{(['create','mkdir','move'].includes(formKind)||formKind==='restore'&&dialog.editDestination)?<><Field label={formKind==='mkdir'?'文件夹名称':'文件名称'} value={formName} onChange={v=>{setFormName(v);setPlan(null);}}/><Field label="所在目录（库内相对路径）" value={formParent} onChange={v=>{setFormParent(v);setPlan(null);}}/></>:<Banner>{formKind==='trash'?(dialog.file?.type==='directory'?'此文件夹及其中的文件将移入回收站，可以恢复。':'此文件将移入回收站，可以恢复。'):formKind==='restore'?'将恢复到原位置；同名资料不会被覆盖。':'永久删除后无法通过回收站恢复。'}</Banner>}{formKind==='restore'?<button className="restore-destination" onClick={()=>setDialog(d=>({...d!,editDestination:!d?.editDestination}))}>{dialog.editDestination?'使用当前恢复位置':'更改恢复位置'}</button>:null}{plan&&!['trash','restore','purge'].includes(formKind)?<Banner>预览已通过。{plan.linkUpdates?'将更新 '+plan.linkUpdates+' 个明确引用。':''}{plan.unresolvedLinks?.length?'另有 '+plan.unresolvedLinks.length+' 处短名链接需要人工核对。':''}</Banner>:null}<div className="row-actions"><button onClick={closeDialog} disabled={busy}>取消</button>{['trash','restore','purge'].includes(formKind)?<><button disabled={busy} onClick={()=>setDialog(d=>({...d!,preview:!d?.preview}))}><FileSearch size={15}/>{dialog.preview?'收起文件预览':'预览文件'}</button><button className={formKind==='purge'?'danger':'primary'} disabled={busy} onClick={()=>void dialogAction(async()=>commitOperation(await planOperation()))}>{busy?'正在处理…':formKind==='restore'?'确认恢复':formKind==='purge'?'确认永久删除':'确认移入回收站'}</button></>:!plan?<button className="primary" disabled={busy} onClick={()=>void dialogAction(planOperation)}>检查并预览</button>:<button className="primary" disabled={busy} onClick={()=>void dialogAction(()=>commitOperation())}>{busy?'正在提交…':formKind==='create'?'创建并打开':formKind==='mkdir'?'创建文件夹':'确认移动'}</button>}</div></>:null}
   {dialog.type==='conflict'?<><p>你的输入已保留，请比较后选择处理方式。不会自动覆盖任一版本。</p><div className="compare"><section><h3>磁盘版本</h3><pre>{dialog.disk.text}</pre></section><section><h3>你的草稿</h3><pre>{docs[dialog.path]?.text}</pre></section></div><div className="row-actions"><button className="primary" onClick={()=>operation('create',undefined,docs[dialog.path]?.text)}>草稿另存为副本</button><button onClick={()=>run(async()=>{const disk=dialog.disk;setDocs(v=>({...v,[dialog.path]:{...v[dialog.path],text:disk.text,savedText:disk.text,revision:disk.revision,preview:disk.preview??v[dialog.path].preview,dirty:false,external:false}}));await api('drafts',{remove:dialog.path});closeDialog();})}>采用磁盘版本</button><button onClick={closeDialog}>继续编辑与合并</button></div></>:null}
   {dialog.type==='unsaved'?<><p>以下文件有未保存的更改。可以保存到原文件、保留为本地草稿，或放弃更改后关闭。</p>{Object.values(docs).filter(d=>d.dirty).map(d=><div className="list-line" key={d.path}>{d.path}<span>未保存</span></div>)}<div className="row-actions"><button className="primary" onClick={()=>void dialogAction(saveAndClose)} disabled={busy}>保存更改并关闭</button><button onClick={()=>void dialogAction(keepAndClose)} disabled={busy}>保留草稿并关闭</button><button className="danger-text" onClick={()=>void dialogAction(discardAndClose)} disabled={busy}>不保留更改并关闭</button><button onClick={closeDialog} disabled={busy}>取消关闭</button></div></>:null}
   {dialog.type==='drafts'?<><p>草稿来自客户端本地，没有自动覆盖磁盘文件。</p>{Object.entries(dialog.items??drafts).map(([path,d]:any)=><div className="result-row" key={path}><span><strong>{fileName(path)}</strong><small>{path}</small></span><button onClick={()=>run(async()=>{const current=await loadDoc(path,true);if(d.originalKey){const original=await api<Preview>('editOriginal',{path,originalKey:d.originalKey});current.preview={...original,file:current.preview.file};}current.preview.bom=d.bom??current.preview.bom;setDocs(v=>({...v,[path]:{...current,text:d.text,dirty:d.text!==current.savedText,revision:d.revision,external:d.revision!==current.revision,mode:'source'}}));await openFile(path,activeRef.current,true);setPanes(ps=>ps.map(p=>p.id===activeRef.current?setColumnEditing(p,path,current.preview.kind,true):p));closeDialog();})}>恢复草稿</button></div>)}<button onClick={closeDialog}>暂不恢复</button></>:null}
   {dialog.type==='library'?<><Field label="名称" value={formName} onChange={setFormName}/><Banner>示例资料库保存在客户端数据目录，包含演示资料。创建自己的知识库请使用“打开知识库”并选择空文件夹。</Banner><div className="row-actions"><button onClick={closeDialog}>取消</button><button className="primary" disabled={busy} onClick={()=>void dialogAction(async()=>{await switchLibrary(()=>api('newLibrary',{name:formName}));})}>创建并打开</button></div></>:null}
   {dialog.type==='import'?<><p>创建库内副本，原始文件保持不变。</p>{dialog.files.map((f:any)=><div className="list-line" key={f.stageId}>{f.name}<span>{bytes(f.size)}</span></div>)}<Field label="目标目录" value={formParent} onChange={setFormParent}/><div className="row-actions"><button onClick={closeDialog}>取消</button><button className="primary" disabled={busy} onClick={()=>void dialogAction(async()=>{const results=await api('importCommit',{files:dialog.files,parent:formParent});closeDialog();selectSection('tasks');await refreshTree();notify('完成 '+results.filter((r:any)=>r.state==='completed').length+' 项；失败项可在任务记录中查看。');})}>导入已确认项</button></div></>:null}
   {dialog.type==='backupRestore'?<><p>将恢复 {dialog.plan.files} 个文件到新的知识库副本，不覆盖当前库。</p><Banner>原始字节会校验摘要，索引策略和共享状态随副本恢复。</Banner>{dialog.restored?<div className="row-actions"><button className="primary" onClick={()=>run(async()=>{await api('openLibrary',{root:dialog.restored.copyRoot});location.reload();})}>打开恢复副本</button><button onClick={closeDialog}>留在当前库</button></div>:<div className="row-actions"><button onClick={closeDialog}>取消</button><button className="primary" disabled={busy} onClick={()=>void dialogAction(async()=>{const r=await api('restoreCommit',{planId:dialog.plan.id});setDialog(d=>({...d!,restored:r}));notify('恢复副本已生成');})}>恢复到新副本</button></div>}</>:null}
   {dialog.type==='officeConflict'?<><p>磁盘文件已被其他入口修改。你的编辑与原件快照仍然保留，没有覆盖磁盘文件。</p><div className="row-actions"><button className="primary" onClick={()=>{setFormName(fileName(dialog.path).replace(/(\.[^.]+)$/,' - 编辑副本$1'));setFormParent(parentPath(dialog.path));showDialog({type:'binaryCopy',path:dialog.path,title:'保存编辑副本'});}}>另存编辑副本</button><button onClick={()=>run(async()=>{await loadDoc(dialog.path,true,true);await api('drafts',{remove:dialog.path});closeDialog();})}>采用磁盘版本</button><button onClick={closeDialog}>保留草稿继续编辑</button></div></>:null}
   {dialog.type==='fileCreate'||dialog.type==='binaryCopy'?<><Field label="文件名称" value={formName} onChange={setFormName}/><Field label="所在目录（库内相对路径）" value={formParent} onChange={setFormParent}/><div className="row-actions"><button disabled={busy} onClick={closeDialog}>取消</button><button className="primary" disabled={busy} onClick={()=>void dialogAction(createOfficeFile)}>{busy?'正在保存…':'创建并打开'}</button></div></>:null}
   {dialog.type==='services'?<ServiceSettings/>:null}
   {dialog.type==='upgrades'?<UpgradeSurface library={connection.library}/>:null}
   {dialog.type==='management'?<Suspense fallback={<p>正在加载知识管理工具…</p>}><Management library={connection.library}/></Suspense>:null}
   {dialog.type==='shortcuts'?<ShortcutsSettings bindings={shortcuts} onSave={saveShortcuts}/>:null}
   {dialog.type==='help'?<HelpContent topic={dialog.topic}/>:null}
   {dialog.type==='info'?<><pre className="info-text">{dialog.text}</pre><button className="primary" onClick={closeDialog}>知道了</button></>:null}
  </Modal>:null}
 </div>;
}

