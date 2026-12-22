import React, { useEffect, useState } from 'react';

interface PlayerAvatarProps {
  avatarUrl?: string;
  alt: string;
  fallbackText: string;
  className: string;
}

/**
 * Renders a public Room player's `avatarUrl` when provided and falls back cleanly
 * to initials or a title badge whenever `avatarUrl` is absent, cleared, or fails to load.
 */
export const PlayerAvatar: React.FC<PlayerAvatarProps> = ({
  avatarUrl,
  alt,
  fallbackText,
  className,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [avatarUrl]);

  const trimmedUrl = avatarUrl?.trim();

  if (trimmedUrl && !imgFailed) {
    return (
      <div className={`${className} overflow-hidden`}>
        <img
          src={trimmedUrl}
          alt={alt}
          className="w-full h-full object-cover"
          onError={() => setImgFailed(true)}
        />
      </div>
    );
  }

  return <div className={className}>{fallbackText}</div>;
};
