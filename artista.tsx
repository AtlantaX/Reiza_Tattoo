import {createFileRoute} from '@tanstack/react-router';
import {Header,Footer,Marquee} from '@/components/reiza/layout';
import {ArtistSection} from '@/components/reiza/artist';
import {pageHead} from '@/lib/gallery';
export const Route=createFileRoute('/artista')({head:()=>pageHead('A artista — REIZA TATTOO','Conheça o universo artístico da REIZA TATTOO: arte, pele e expressão.'),component:Artist});
function Artist(){return <><Header/><main><ArtistSection/><Marquee/></main><Footer/></>;}
