import React, { useState } from 'react';
import QrCode from './QrCode';
import useInviteUrl from '../hooks/useInviteUrl';
import { copyRoomUrl, isLocalOnlyUrl } from '../utils/shareRoom';

const RoomInvite = ({ roomUrl }) => {
  const { url, checked } = useInviteUrl(roomUrl);
  const [copied, setCopied] = useState(false);
  const localOnly = isLocalOnlyUrl(url);

  return (
    <section className="room-invite" aria-label="Invite players">
      {!localOnly && <QrCode text={url} label="QR code to join this room" />}
      <div>
        <strong>{localOnly ? 'Invite players' : 'Scan to join'}</strong>
        <code>{url}</code>
        {localOnly && checked && (
          <small>This link only opens on this computer. Connect it to your network to invite others.</small>
        )}
        <button type="button" onClick={async () => {
          if (await copyRoomUrl(url)) setCopied(true);
          else window.prompt('Copy this link to invite players', url);
        }}>{copied ? 'Link copied' : 'Copy invite link'}</button>
      </div>
    </section>
  );
};

export default RoomInvite;
