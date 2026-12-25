import { ImageResponse } from "next/og";

// Adapt the site's own pastel wordmark into a square, legible small-size mark.
export function GET(request: Request) {
  const requested = Number(new URL(request.url).searchParams.get("size"));
  const size = [64, 180, 192, 512].includes(requested) ? requested : 64;
  return new ImageResponse(
    <div style={{display:"flex",position:"relative",alignItems:"center",justifyContent:"center",width:"100%",height:"100%",background:"#11131F",borderRadius:size*.22}}>
      <div style={{display:"flex",alignItems:"center",fontSize:size*.47,fontWeight:700,letterSpacing:-size*.03,lineHeight:1}}>
        <span style={{color:"#bae6fd"}}>I</span><span style={{color:"#f5d0fe"}}>K</span><span style={{color:"#c7b8ff"}}>A</span>
      </div>
      <div style={{display:"flex",position:"absolute",right:size*.15,top:size*.15,background:"#eef3ff",width:size*.085,height:size*.085,transform:"rotate(45deg)",borderRadius:size*.01}}/>
    </div>,
    {width:size,height:size,headers:{"Cache-Control":"public, max-age=86400"}},
  );
}
