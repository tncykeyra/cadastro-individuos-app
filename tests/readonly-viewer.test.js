import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const main = read('src/main.js');
const userFunction = read('supabase/functions/invite-user/index.ts');
const permissions = read('supabase/migrations/20261130120100_readonly_viewer_permissions.sql');
const records = read('src/react/RecordsList.jsx');
const person = read('src/react/PersonDetail.jsx');
const vehicle = read('src/react/VehicleDetail.jsx');

test('perfil de consulta é aceito e recebe apenas navegação de leitura', () => {
  assert.match(main, /\['operator','admin','master','viewer'\]\.includes\(state\.profile\?\.role\)/);
  assert.match(main, /viewer\?\[\['dashboard','Painel da cidade'\],\['people','Indivíduos'\],\['vehicles','Veículos'\]\]/);
  assert.match(main, /data-team-tab="viewer"/);
  assert.match(main, /action:'create-email-user'/);
});

test('criação de conta de consulta exige master e associa a cidade', () => {
  assert.match(userFunction, /Somente o administrador master pode criar usuários de consulta/);
  assert.match(userFunction, /role: 'viewer'/);
  assert.match(userFunction, /city_roles: \[\{ city_id: cityId, role: 'viewer' \}\]/);
  assert.match(userFunction, /\['operator', 'admin', 'viewer'\]\.includes\(authorizationRow\.role\)/);
  assert.match(userFunction, /from\('city_memberships'\)[\s\S]*?upsert\(memberships/);
});

test('bloqueio de escrita é aplicado no banco e não somente na interface', () => {
  assert.match(permissions, /role in \('operator','admin','viewer'\)/);
  assert.match(permissions, /create or replace function public\.can_write_app\(\)/);
  assert.match(permissions, /authorized_emails_allowed_role[\s\S]*?role in \('operator','admin','viewer'\)/);
  assert.match(permissions, /viewer_storage_update_guard[\s\S]*?using \(\s*public\.can_write_app\(\)/);
  assert.match(permissions, /viewer_storage_delete_guard[\s\S]*?using \(\s*public\.can_write_app\(\)/);
  assert.match(permissions, /create trigger guard_readonly_viewer_write before insert or update or delete/);
  assert.match(permissions, /create policy viewer_storage_insert_guard[\s\S]*?with check \(\s*public\.can_write_app\(\)/);
  assert.match(permissions, /provider'\)='email'[\s\S]*?p\.role='viewer'/);
});

test('ações de inclusão e edição ficam ocultas no perfil de consulta', () => {
  assert.match(records, /\{onAdd && <Button onClick=\{onAdd\}>/);
  assert.match(person, /!readOnly && <Button type="button" data-edit-person/);
  assert.match(vehicle, /!readOnly && <Button type="button" className="vehicle-detail-action vehicle-edit-action"/);
  assert.match(vehicle, /!readOnly && <Button type="button" className="vehicle-detail-action vehicle-associate-action"/);
});
