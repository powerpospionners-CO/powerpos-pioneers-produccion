"use client";
import {useState} from "react";
import {MapPin,Navigation,ExternalLink} from "lucide-react";
import {enlacesMapaEmpresa} from "../lib/mapaEmpresa";
export default function MapaEmpresa({nombre,direccion}:{nombre:string;direccion?:string|null}) {
 const [cargar,setCargar]=useState(false);
 const enlaces=enlacesMapaEmpresa(direccion);
 if(!enlaces) return null;
 return <section className="store-map" id="ubicacion" aria-label={`Ubicación de ${nombre}`}>
  <div className="store-map-heading"><div><div className="eyebrow"><MapPin size={16}/> Estamos cerca</div><h2>Encuéntranos <em>aquí.</em></h2><p>{direccion}</p></div>
   <a className="button primary" href={enlaces.comoLlegar} target="_blank" rel="noopener noreferrer"><Navigation size={18}/> Cómo llegar</a>
  </div>
  <div className="store-map-frame">{cargar ? <iframe key={enlaces.incrustado} title={`Mapa de ${nombre}: ${direccion}`} src={enlaces.incrustado} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen /> : <div className="store-map-consent"><MapPin size={32}/><p>Al cargar el mapa te conectarás con Google Maps, que recibirá datos de conexión como tu IP.</p><button type="button" className="button primary" onClick={()=>setCargar(true)}>Cargar mapa de Google</button></div>}</div>
  <div className="store-map-footer"><p>Ubicación según la dirección registrada por la empresa.</p><a href={enlaces.buscar} target="_blank" rel="noopener noreferrer">Abrir en Google Maps <ExternalLink size={15}/></a></div>
 </section>;
}
