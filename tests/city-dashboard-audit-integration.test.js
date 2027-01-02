import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { calculateCadastroQuality, markDuplicatePairNotDuplicate } from '../src/react/cadastro-quality.js';

test('painel da cidade permanece renderizado antes e depois da auditoria e da dispensa de duplicidade', async () => {
  const storageValues = new Map();
  const storage = {
    getItem: key => storageValues.get(key) ?? null,
    setItem: (key, value) => storageValues.set(key, value),
  };
  const records = [
    { id: 'p-a', full_name: 'Pessoa Alfa', cpf_digits: '11111111111', address_primary: 'Rua Teste 1', photo_path: 'fixture/a' },
    { id: 'p-b', full_name: 'Pessoa Alfa Dois', cpf_digits: '11111111111', address_primary: 'Rua Teste 2', photo_path: 'fixture/b' },
    { id: 'p-c', full_name: 'Pessoa Beta', cpf_digits: '22222222222', address_primary: 'Rua Teste 3', photo_path: 'fixture/c' },
    { id: 'p-d', full_name: 'Pessoa Beta Dois', cpf_digits: '22222222222', address_primary: 'Rua Teste 4', photo_path: 'fixture/d' },
  ];
  const stats = { people: 4, cpf: 4, vehicles: 2, warrants: 1 };
  const props = {
    cityName: 'Cidade de Teste (dados fictícios)',
    roleLabel: 'Operador',
    stats,
    photoStats: { count: 4, complete: true },
    busy: false,
    onRefresh: () => {},
    onNavigate: () => {},
    onQualityRetry: () => {},
    offlineDownload: { enabled: false, wifi: false },
    onDownloadOffline: () => {},
    onDisableOfflineDownload: () => {},
    pendingIdentityCount: 0,
    pendingVehiclePlateCount: 0,
  };
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  const vite = await createServer({
    configFile: false,
    root: process.cwd(),
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'error',
  });
  try {
    const { default: CityDashboard, CityDashboardErrorBoundary } = await vite.ssrLoadModule('/src/react/CityDashboard.jsx');
    const render = qualityData => renderToStaticMarkup(
      React.createElement(CityDashboardErrorBoundary, { onRetry: () => {} },
        React.createElement(CityDashboard, { ...props, qualityData, qualityLoading: false, qualityError: '' }),
      ),
    );

    const firstAudit = calculateCadastroQuality(records, []);
    const firstMarkup = render(firstAudit);
    assert.match(firstMarkup, /Cidade de Teste \(dados fictícios\)/);
    assert.match(firstMarkup, /Qualidade dos cadastros/);
    assert.match(firstMarkup, /Resumo operacional/);
    assert.match(firstMarkup, /Pessoa Alfa/);
    assert.match(firstMarkup, /Pessoa Beta/);
    assert.match(firstMarkup, /Não é duplicado/);
    assert.match(firstMarkup, /Indivíduos cadastrados/);
    assert.match(firstMarkup, /Veículos cadastrados/);

    const pairToDismiss = firstAudit.duplicatePairs.find(pair => pair.left.id === 'p-a' || pair.right.id === 'p-a');
    assert.ok(pairToDismiss, 'o mock deve conter o par Alfa');
    markDuplicatePairNotDuplicate(pairToDismiss.left, pairToDismiss.right, storage);

    // Simula uma nova auditoria local após a decisão, com a mesma fonte de mocks.
    const secondAudit = calculateCadastroQuality(records, []);
    const secondMarkup = render(secondAudit);
    assert.doesNotMatch(secondMarkup, /Pessoa Alfa Dois/);
    assert.match(secondMarkup, /Pessoa Beta/);
    assert.match(secondMarkup, /Pessoa Beta Dois/);
    assert.match(secondMarkup, /Não é duplicado/);
    assert.match(secondMarkup, /Resumo operacional/);
    assert.match(secondMarkup, /Indivíduos cadastrados/);
    assert.match(secondMarkup, /Veículos cadastrados/);
    assert.match(secondMarkup, /Acesso rápido/);
    assert.equal(secondAudit.duplicatePairs.length, 1);
    assert.equal(secondAudit.duplicatePairs[0].left.id, 'p-c');
  } finally {
    await vite.close();
    if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage);
    else delete globalThis.localStorage;
  }
});

test('painel possui limite visual de erro em vez de deixar o conteúdo branco', async () => {
  const vite = await createServer({
    configFile: false,
    root: process.cwd(),
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'error',
  });
  try {
    const { CityDashboardErrorBoundary } = await vite.ssrLoadModule('/src/react/CityDashboard.jsx');
    assert.equal(typeof CityDashboardErrorBoundary, 'function');
    assert.match(String(CityDashboardErrorBoundary), /getDerivedStateFromError/);
  } finally {
    await vite.close();
  }
});
