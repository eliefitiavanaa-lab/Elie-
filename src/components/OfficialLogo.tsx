import React from 'react';
import { User } from 'lucide-react';
import { APP_LOGO_PATH } from '../i18n';

interface OfficialLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<OfficialLogoProps['size']>, string> = {
  xs: 'w-8 h-8',
  sm: 'w-11 h-11',
  md: 'w-16 h-16',
  lg: 'w-24 h-24',
  xl: 'w-32 h-32',
};

export const OfficialLogo: React.FC<OfficialLogoProps> = ({ size = 'md', className = '' }) => {
  return (
    <div
      className={`${SIZE_CLASSES[size]} rounded-full overflow-hidden shrink-0 ring-2 ring-amber-400/90 shadow-lg bg-[#0A192F] ${className}`}
    >
      <img
        src={APP_LOGO_PATH}
        alt="ÆF FOOT PREDICTOR – ALL FOOTBALL Logo Officiel"
        className="w-full h-full object-cover"
      />
    </div>
  );
};

interface UserAvatarProps {
  photoURL?: string;
  displayName?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const AVATAR_SIZES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  sm: 'w-9 h-9',
  md: 'w-12 h-12',
  lg: 'w-20 h-20',
};

export const UserAvatar: React.FC<UserAvatarProps> = ({
  photoURL,
  displayName = 'Membre',
  size = 'md',
  className = '',
}) => {
  const [imgError, setImgError] = React.useState(false);

  React.useEffect(() => {
    setImgError(false);
  }, [photoURL]);

  if (photoURL && !imgError) {
    return (
      <img
        src={photoURL}
        alt={displayName}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${AVATAR_SIZES[size]} rounded-full object-cover shrink-0 ring-2 ring-amber-400/70 bg-slate-200 dark:bg-slate-800 ${className}`}
      />
    );
  }

  return (
    <div
      aria-label={displayName}
      className={`${AVATAR_SIZES[size]} rounded-full shrink-0 flex items-center justify-center bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 ring-1 ring-slate-300 dark:ring-slate-700 ${className}`}
    >
      <User className={size === 'lg' ? 'w-9 h-9' : size === 'sm' ? 'w-4 h-4' : 'w-6 h-6'} />
    </div>
  );
};
