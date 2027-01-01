import React from 'react';
import './loading-state.css';

const iconUrl = (import.meta.env.BASE_URL || '/') + 'icon.svg';

export default function LoadingState({ title = 'Preparando seu espaço de trabalho', message = 'Aguarde enquanto concluímos esta etapa.', variant = 'section', skeleton = false, className = '' }) {
  return <section className={'app-loading-state app-loading-state--' + variant + (className ? ' ' + className : '')} role="status" aria-live="polite" aria-busy="true">
    <div className="app-loading-state__card">
      <img className="app-loading-state__logo" src={iconUrl} alt="" />
      <strong className="app-loading-state__brand">Cadastro Criminal</strong>
      <span className="app-loading-state__track" aria-hidden="true"><i /></span>
      <span className="app-loading-state__title">{title}</span>
      {message ? <small className="app-loading-state__message">{message}</small> : null}
      {skeleton ? <span className="app-loading-state__skeleton" aria-hidden="true"><i/><i/><i/><i/></span> : null}
    </div>
  </section>;
}
