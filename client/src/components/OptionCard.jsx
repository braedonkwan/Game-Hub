import React from 'react';

const OptionCard = ({ title, description, eyebrow, submitted = false, disabled = false, onClick }) => (
  <button
    type="button"
    className={`selection-box${submitted ? ' selection-box--submitted' : ''}`}
    onClick={onClick}
    disabled={disabled}
    aria-pressed={submitted}
  >
    {eyebrow ? <span className="selection-eyebrow">{eyebrow}</span> : null}
    <span className="selection">
      <strong>{title}</strong>
    </span>
    {description ? (
      <span className="selection selection-description">{description}</span>
    ) : null}
  </button>
);

export default OptionCard;
