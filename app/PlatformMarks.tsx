export function MelonMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8.1" fill="none" stroke="#00CD3C" strokeWidth="3.1" />
      <circle cx="12" cy="12" r="2.35" fill="#00CD3C" />
    </svg>
  );
}

export function SpotifyMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="11" fill="#1ED760" />
      <path
        fill="none"
        stroke="#11131F"
        strokeWidth="1.8"
        strokeLinecap="round"
        d="M6.3 9.15c3.9-1.25 8.45-.85 11.55.85M6.75 12.2c3.25-1.05 7.2-.7 9.95.85M7.25 15.15c2.65-.85 5.8-.55 8.15.75"
      />
    </svg>
  );
}

export function YoutubeMusicMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="11" fill="#FF0033" />
      <circle cx="12" cy="12" r="7.2" fill="none" stroke="#fff" strokeWidth="1.15" />
      <path fill="#fff" d="M10 8.3 16 12 10 15.7Z" />
    </svg>
  );
}

export function PlatformBrandMark({id}:{id:string}) {
  if(id==="melon")return <MelonMark/>;
  if(id==="youtube")return <YoutubeMusicMark/>;
  if(id==="spotify")return <SpotifyMark/>;
  return null;
}
