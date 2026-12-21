import {createFileRoute} from '@tanstack/react-router';
import {Header,Footer} from '@/components/reiza/layout';
import {GalleryGrid} from '@/components/reiza/gallery';
import {categories,pageHead} from '@/lib/gallery';
export const Route=createFileRoute('/galeria')({validateSearch:(search):{estilo?:string}=>typeof search['estilo']==='string'?{estilo:search['estilo']}:{},head:()=>pageHead('Trabalhos — REIZA TATTOO','Explore tatuagens fine line, blackwork e botânicas da REIZA TATTOO.'),component:GalleryPage});
function GalleryPage(){const {estilo}=Route.useSearch();const navigate=Route.useNavigate();const category=categories.includes(estilo??'')?estilo!:'Todos';return <><Header/><main className="section gallery-page"><span className="eyebrow">PORTFÓLIO REIZA TATTOO</span><h1>Arte que você<br/><em>leva com você.</em></h1><p className="intro">Um encontro entre histórias, formas e identidade.</p><div className="filter-row">{categories.map(item=><button key={item} className={category===item?'filter active':'filter'} onClick={()=>void navigate({to:'.',search:item==='Todos'?{}:{estilo:item}})}>{item}</button>)}</div><GalleryGrid category={category}/></main><Footer/></>;}
