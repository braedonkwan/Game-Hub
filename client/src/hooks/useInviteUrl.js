import { useEffect, useState } from 'react';
import { findInviteUrl, getRoomUrl } from '../utils/shareRoom';

// Starts with the page's own address and upgrades it once the server answers.
const useInviteUrl = (roomUrl = getRoomUrl()) => {
  const [invite, setInvite] = useState({ url: roomUrl, checked: false });

  useEffect(() => {
    let current = true;
    findInviteUrl(roomUrl).then((url) => {
      if (current) setInvite({ url, checked: true });
    });
    return () => { current = false; };
  }, [roomUrl]);

  return invite;
};

export default useInviteUrl;
