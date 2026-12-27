import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./moments.css";

export const metadata: Metadata = {
  title: {
    default: "IKAHIVE Moments — IVE · KiiiKiii Photo Archive",
    template: "%s · IKAHIVE Moments",
  },
  description: "IKAHIVE Moments 0.1.2 Preview — IVE · KiiiKiii photo archive with member and source filters.",
};

const themeBoot = `(function(){try{var d=document.documentElement;var t=localStorage.getItem("ikahive-moments-theme");if(t!=="light"&&t!=="dark"){t=(window.matchMedia&&window.matchMedia("(prefers-color-scheme: light)").matches)?"light":"dark"}d.setAttribute("data-moments-theme",t);var l=localStorage.getItem("ikahive-moments-locale");if(l!=="ko"&&l!=="en"){l=((navigator.language||"ko").toLowerCase().indexOf("ko")===0)?"ko":"en"}d.setAttribute("data-moments-locale",l)}catch(e){}})();`;

export default function MomentsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: themeBoot }} />
      {children}
    </>
  );
}
