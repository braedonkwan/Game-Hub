import React, { useMemo } from 'react';
import { encode } from 'uqr';

// Dark on white with a two-module margin, so phone cameras can read it on the dark theme.
const QrCode = ({ text, label }) => {
  const { size, path } = useMemo(() => {
    const code = encode(text, { ecc: 'M', border: 2 });
    return {
      size: code.size,
      path: code.data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join(''),
    };
  }, [text]);

  return (
    <svg className="qr-code" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#170d33" />
    </svg>
  );
};

export default QrCode;
