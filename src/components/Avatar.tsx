import { useState } from 'react';

interface AvatarProps {
  src: string;
  name: string;
  sizeClass?: string;
}

export function Avatar({ src, name, sizeClass = 'w-11 h-11' }: AvatarProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`${sizeClass} rounded-full bg-gradient-to-br from-[#F4D8E1] to-[#E6B8C8] text-[#7A1634] font-display font-semibold flex items-center justify-center shrink-0 select-none`}
        aria-label={name}
      >
        {name.slice(0, 1).toUpperCase()}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={`${name} portrait`}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClass} rounded-full object-cover shrink-0 bg-[#EAECEF]`}
    />
  );
}
