"""Local read-only Santander collector. Never prints credentials or bank page HTML."""
import argparse
import atexit
import hashlib
import hmac
import json
import logging
import os
import re
import sys
import time
import traceback
import urllib.error
import urllib.request
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo
from session_policy import STATE_DIR, SessionRequired, read_state, pause, reserve_login

ROOT = Path(__file__).resolve().parents[1]
TZ = ZoneInfo('America/Santiago')
_runtime = None
_context = None


def close_browser():
    global _runtime, _context
    try:
        if _context:
            _context.close()
        if _runtime:
            _runtime.stop()
    except Exception:
        pass
    finally:
        _runtime = _context = None


atexit.register(close_browser)


def configuration():
    from dotenv import dotenv_values
    config = dict(dotenv_values(ROOT / '.env.dashboard'))
    config.update(dotenv_values(ROOT / '.env.santander'))
    for key in config:
        if key in os.environ:
            config[key] = os.environ[key]
    url = config.get('FINSYS_URL', 'http://127.0.0.1:3001').rstrip('/')
    # Never send the signed feed to an arbitrary remote URL.
    from urllib.parse import urlparse
    parsed = urlparse(url)
    if parsed.scheme != 'http' or parsed.hostname not in ('localhost', '127.0.0.1') or parsed.username:
        raise ValueError('FINSYS_URL debe apuntar al FinSys local.')
    secret = config.get('APP_ENCRYPTION_KEY') or config.get('N8N_ENCRYPTION_KEY')
    if not secret:
        raise ValueError('Falta la clave local de FinSys en .env.dashboard.')
    config['FINSYS_URL'] = url
    return config, secret


def api(config, secret, path, body=None):
    method = 'GET' if body is None else 'POST'
    raw = '' if body is None else json.dumps(body, ensure_ascii=False, separators=(',', ':'))
    timestamp = str(int(time.time()))
    key = hmac.digest(secret.encode(), b'finsys-local-bank-v1', 'sha256')
    signature = hmac.new(key, f'{method}\n{path}\n{timestamp}\n{raw}'.encode(), hashlib.sha256).hexdigest()
    request = urllib.request.Request(config['FINSYS_URL'] + path,
        data=None if body is None else raw.encode(), method=method,
        headers={'Content-Type': 'application/json', 'X-Bank-Timestamp': timestamp,
                 'X-Bank-Signature': signature})
    # Do not follow a redirect carrying the signature or banking data.
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):
            return None
    with urllib.request.build_opener(NoRedirect).open(request, timeout=60) as response:
        return json.load(response)


def money_after_label(text, labels):
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    matches = []
    for index, line in enumerate(lines):
        for label in labels:
            match = re.fullmatch(re.escape(label) + r'\s*:?\s*(.*)', line, re.IGNORECASE)
            if not match:
                continue
            value = match.group(1) or (lines[index + 1] if index + 1 < len(lines) else '')
            if re.fullmatch(r'(?:CLP|USD|US\$|\$)', value) and index + 2 < len(lines):
                value += ' ' + lines[index + 2]
            # Only explicit currency amounts directly beside an exact label.
            if re.fullmatch(r'(?:CLP|USD|US\$|\$)\s*\d[\d.]*\s*(?:,\d{1,2})?', value):
                digits = re.sub(r'^(?:CLP|USD|US\$|\$)\s*', '', value)
                matches.append(float(digits.replace('.', '').replace(',', '.').replace(' ', '')))
    return matches[0] if matches and len(set(matches)) == 1 else None


def summary(text, last4, currency):
    return {'last4': last4, 'currency': currency,
        'outstanding': money_after_label(text, ['Facturado pendiente', 'Monto facturado pendiente', 'Saldo facturado pendiente']),
        'statementTotal': money_after_label(text, ['Monto total facturado', 'Total facturado']),
        'minimumPayment': money_after_label(text, ['Pago mínimo', 'Pago Mínimo del mes', 'Monto mínimo a pagar']),
        'unbilledTotal': money_after_label(text, ['Total por facturar', 'Monto por facturar']),
        'dueDate': None}


def normalized(movement, status=None):
    last4 = re.sub(r'\D', '', movement.account_id or '')[-4:]
    if len(last4) != 4:
        raise ValueError('No se pudo identificar la cuenta de un movimiento.')
    if movement.currency not in ('CLP', 'USD'):
        raise ValueError('Moneda no compatible.')
    return {'last4': last4, 'date': movement.date.date().isoformat(),
        'description': movement.description.strip()[:300], 'amount': float(movement.amount),
        'currency': movement.currency,
        'accountType': 'credit' if movement.account_type == 'credito' else 'checking',
        'billingStatus': status}


def collect(config, allow_login=False):
    global _runtime, _context
    from fintself.scrapers.cl.santander import SantanderScraper
    from fintself.core.exceptions import DataExtractionError, LoginError
    from fintself.utils.logging import logger
    from fintself.core.models import MovementModel
    from fintself.utils.parsers import parse_chilean_amount, parse_chilean_date
    from playwright.sync_api import expect, sync_playwright
    # The upstream logger enables variable diagnostics; disable it entirely.
    logger.remove()
    logging.getLogger('playwright').setLevel(logging.CRITICAL)

    class LocalSantander(SantanderScraper):
        def __init__(self):
            super().__init__(headless=False, debug_mode=False)
            self.records = []
            self.summaries = {}
            self.checking_accounts = []
            self.warnings = []
            self.phase = 'starting'

        def _extract_and_store_account_ids(self):
            self.phase = 'account_summary'
            super()._extract_and_store_account_ids()
            page = self._ensure_page()
            for box in page.locator('#cuentas div.box-product').all():
                parts = box.locator('div.datos p')
                if parts.count() < 2:
                    continue
                name = parts.nth(0).inner_text().lower()
                last4 = re.sub(r'\D', '', parts.nth(1).inner_text())[-4:]
                if len(last4) != 4:
                    continue
                currency = 'USD' if 'dólar' in name else 'CLP'
                text = box.inner_text()
                self.checking_accounts.append((last4, currency))
                self.summaries[('checking', last4, currency)] = {
                    'last4': last4, 'currency': currency, 'accountType': 'checking',
                    'availableBalance': money_after_label(text, ['Saldo disponible', 'Disponible']),
                    'currentBalance': money_after_label(text, ['Saldo contable', 'Saldo actual']),
                }

        def _save_debug_info(self, step_name):
            pass

        def _switch_currency_tab(self, currency):
            self.phase = f'currency_{currency}'
            page = self._ensure_page()
            label = 'Dólares' if currency == 'USD' else 'Pesos'
            toggle = page.locator('mat-button-toggle:visible').filter(
                has_text=re.compile(r'^\s*' + re.escape(label) + r'\s*$')).first
            toggle.locator('button').first.click()
            expect(toggle).to_have_class(re.compile(r'mat-button-toggle-checked|actived'), timeout=15000)
            page.wait_for_timeout(1500)

        def _login(self):
            page = self._ensure_page()
            self.phase = 'login_navigation'
            self._navigate(self.LOGIN_URL, timeout_override=90000)
            self.phase = 'login_button'
            self._click('role=button[name="Ingresar al sitio privado"]')
            manual = config.get('SANTANDER_MANUAL_LOGIN', 'false').lower() == 'true'
            if not manual:
                self.phase = 'login_form'
                frame = page.frame_locator('#login-frame')
                frame.get_by_role('textbox', name='RUT', exact=True).fill(self.user)
                frame.get_by_role('textbox', name='Clave', exact=True).fill(self.password)
                self.phase = 'login_submit'
                frame.get_by_role('button', name='Ingresar', exact=True).click()
            # User can complete bank-issued MFA in the visible local window.
            timeout = min(max(int(config.get('SANTANDER_LOGIN_TIMEOUT_SECONDS') or 180), 30), 600)
            try:
                self.phase = 'login_mfa'
                expect(page.locator("h3:has-text('Hola')").first).to_be_visible(timeout=timeout * 1000)
            except Exception:
                raise LoginError('login_or_mfa_required') from None

        def _extract_credit_card_movements(self, status, currency):
            self.phase = f'credit_{status}_{currency}'
            page = self._ensure_page()
            selector = 'div.card.table-container.show' if status == 'no_facturados' else 'div.container-tabla'
            empty = page.get_by_text('no tienes movimientos', exact=False).first
            # Locator waits work under the bank's CSP without JavaScript eval.
            container = page.locator(selector).first
            container.or_(empty).first.wait_for(state='visible', timeout=30000)
            result = []
            if not (empty.count() and empty.is_visible()):
                rows = page.locator(f'{selector} table.mat-table tbody tr.mat-row')
                if rows.count() == 0:
                    raise DataExtractionError('incomplete_bank_view')
                last_date = ''
                if os.environ.get('SANTANDER_DIAGNOSE_LABELS') == '1':
                    print('Columnas de consulta: ' + json.dumps([
                        cell.get_attribute('class') for cell in rows.first.locator('td').all()]), flush=True)
                for row in rows.all():
                    date = row.locator('td.mat-column-date').inner_text().strip()
                    last_date = date or last_date
                    date_value = parse_chilean_date(last_date)
                    description = row.locator('td.mat-column-detail').inner_text().strip()
                    if status == 'no_facturados':
                        charge = parse_chilean_amount(row.locator('td.mat-column-amountCharge').inner_text().strip())
                        payment = parse_chilean_amount(row.locator('td.mat-column-paymentAmount').inner_text().strip())
                        if charge and payment:
                            raise DataExtractionError('ambiguous_charge_and_payment')
                        amount = -abs(charge) if charge else abs(payment)
                    else:
                        amount = -parse_chilean_amount(row.locator('td.mat-column-amount').inner_text().strip())
                    if re.search(r'nota de cr[eé]dito|devoluci[oó]n|reembolso|monto cancelado', description, re.I):
                        amount = abs(amount)
                    if not date_value or not description or not amount:
                        raise DataExtractionError('incomplete_bank_rows')
                    result.append(MovementModel(date=date_value, description=description, amount=amount,
                        currency=currency, account_id=self._get_account_id('credito', currency),
                        account_type='credito', raw_data={}))
            billing = 'unbilled' if status == 'no_facturados' else 'billed'
            self.records.extend(normalized(item, billing) for item in result)
            account = self._get_account_id('credito', currency)
            last4 = re.sub(r'\D', '', account or '')[-4:]
            if len(last4) == 4:
                # Use the summary for this selected card/currency, excluding carousel labels.
                text = page.locator('body').first.inner_text()
                if os.environ.get('SANTANDER_DIAGNOSE_LABELS') == '1':
                    labels = [line.strip() for line in text.splitlines()
                              if re.search(r'factur|saldo|total|pago|venci|cuota|cupo', line, re.I)
                              and not re.search(r'\d', line) and len(line.strip()) < 80]
                    print('Rótulos del portal: ' + json.dumps(list(dict.fromkeys(labels)), ensure_ascii=False), flush=True)
                data = summary(text, last4, currency)
                previous = self.summaries.setdefault((last4, currency), data)
                for key, value in data.items():
                    if value is not None:
                        previous[key] = value
            return result

        def _extract_debit_card_movements(self, currency):
            self.phase = f'checking_{currency}'
            result = super()._extract_debit_card_movements(currency)
            self.records.extend(normalized(item) for item in result)
            return result

        def _scrape_debit_card_movements(self):
            page = self._ensure_page()
            movements = []
            for account_index, (last4, currency) in enumerate(self.checking_accounts):
                self.phase = f'checking_navigation_{currency}'
                self._navigate(self.DASHBOARD_URL, timeout_override=60000)
                expect(page.locator("h3:has-text('Hola')").first).to_be_visible(timeout=40000)
                box = page.locator('#cuentas div.box-product:visible').filter(has_text=last4).first
                self.account_ids['corriente'][currency] = last4
                try:
                    if os.environ.get('SANTANDER_DIAGNOSE_LABELS') == '1':
                        print('Controles de cuenta: ' + json.dumps([{
                            'class': element.get_attribute('class'),
                            'role': element.get_attribute('role'),
                            'label': re.sub(r'\d', 'X', element.inner_text())[:100],
                        } for element in box.locator('a,button,em').all()], ensure_ascii=False), flush=True)
                    if account_index == 0:
                        control = page.get_by_role('region', name=re.compile(r'^Cuentas')).first.get_by_role('emphasis').first
                        control.click(timeout=10000)
                    else:
                        box.click(timeout=10000)
                    page.get_by_text('Mis movimientos', exact=False).first.wait_for(state='visible', timeout=20000)
                    rows = self._extract_debit_card_movements(currency)
                    if not rows:
                        self.warnings.append('checking_movements_incomplete')
                    movements.extend(rows)
                except Exception:
                    self.warnings.append('checking_movements_incomplete')
            return movements

    scraper = LocalSantander()
    try:
        if _context is None:
            STATE_DIR.mkdir(parents=True, mode=0o700, exist_ok=True)
            os.chmod(STATE_DIR, 0o700)
            _runtime = sync_playwright().start()
            _context = _runtime.chromium.launch_persistent_context(
                user_data_dir=str(STATE_DIR / 'browser-profile'), headless=False,
                locale='es-CL', timezone_id='America/Santiago')
        scraper.page = _context.pages[0] if _context.pages else _context.new_page()
        scraper.page.set_default_timeout(30000)
        scraper.user = config.get('SANTANDER_RUT') or ''
        scraper.password = config.get('SANTANDER_PASSWORD') or ''
        scraper.phase = 'existing_session'
        scraper._navigate(scraper.DASHBOARD_URL, timeout_override=60000)
        try:
            expect(scraper.page.locator("h3:has-text('Hola')").first).to_be_visible(timeout=10000)
        except Exception:
            if not allow_login:
                raise SessionRequired('session_expired') from None
            reserve_login(explicit=True)
            scraper._login()
        scraper._scrape_movements()
    except SessionRequired:
        raise
    except Exception as error:
        # Classify known technical errors without forwarding bank text or account data.
        reason = type(error).__name__
        for needle, code in [('content security policy', 'CSP'), ('unsafe-eval', 'CSP'),
                             ('strict mode violation', 'AmbiguousSelector'),
                             ('net::', 'NetworkError'), ('target closed', 'BrowserClosed')]:
            if needle in str(error).lower():
                reason = code
                break
        frames = [frame for frame in traceback.extract_tb(error.__traceback__)
                  if frame.filename == __file__]
        if frames:
            reason += f'_line_{frames[-1].lineno}'
        raise RuntimeError(f'bank_stage:{scraper.phase}:{reason}') from None
    if not scraper.records and not scraper.summaries:
        raise DataExtractionError('empty_extraction')
    return {'status': 'success', 'observedAt': datetime.now(TZ).isoformat(),
            'records': scraper.records, 'summaries': list(scraper.summaries.values()),
            'warnings': list(set(scraper.warnings))}


def ready(config):
    return config.get('SANTANDER_MANUAL_LOGIN', '').lower() == 'true' or bool(
        config.get('SANTANDER_RUT') and config.get('SANTANDER_PASSWORD'))


def attempt(config, secret, allow_login=False):
    api(config, secret, '/api/bank-sync/santander', {'status': 'running'})
    print('Consultando la sesión local de Santander.', flush=True)
    try:
        result = api(config, secret, '/api/bank-sync/santander', collect(config, allow_login))
        print(f"Lectura guardada: {result['imported']} movimientos; {result['review']} por revisar.", flush=True)
        return True
    except SessionRequired:
        api(config, secret, '/api/bank-sync/santander', {'status': 'session_required'})
        print('Se requiere una sesión manual. No se envió otro ingreso al banco.', flush=True)
        return False
    except Exception as error:
        # Exception messages from third party code can contain financial information.
        api(config, secret, '/api/bank-sync/santander', {'status': 'error', 'errorCode': 'bank_login_or_extraction_failed'})
        if re.fullmatch(r'bank_stage:[A-Za-z_]+:[A-Za-z_0-9]+', str(error)):
            print(str(error), flush=True)
        print('La lectura no se completó. Revisa la ventana bancaria o vuelve a solicitarla desde Tarjetas.', flush=True)
        return False


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--watch', action='store_true', help='Escucha el botón de FinSys y actualiza diariamente a las 06:00 de Chile.')
    parser.add_argument('--check', action='store_true', help='Comprueba configuración y autenticación local sin entrar al banco.')
    parser.add_argument('--pause', action='store_true', help='Pausa el conector sin contactar al banco.')
    parser.add_argument('--login', action='store_true', help='Autoriza un único ingreso explícito; luego reutiliza la sesión.')
    args = parser.parse_args()
    if args.pause:
        config, secret = configuration()
        pause()
        api(config, secret, '/api/bank-sync/santander', {'status': 'paused'})
        print('Conector pausado. No se abrió el banco.')
        return
    import fcntl
    private_dir = ROOT / 'bank-sync' / 'private'
    private_dir.mkdir(mode=0o700, exist_ok=True)
    lock = open(private_dir / 'collector.lock', 'a')
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        print('Ya hay un conector Santander ejecutándose.', file=sys.stderr)
        return
    config, secret = configuration()
    if args.check:
        result = api(config, secret, '/api/bank-sync/santander/job')
        print(json.dumps({'dashboard': 'ok', 'credentialsConfigured': ready(config), 'pending': result['requested']}))
        return
    if read_state().get('paused') and not args.login:
        print('Conector pausado. No se abrirá el banco ni se usarán las claves.')
        return
    if args.login and read_state().get('last_login_at') is not None:
        from session_policy import LOGIN_COOLDOWN
        if time.time() - read_state()['last_login_at'] < LOGIN_COOLDOWN:
            print('Protección local activa: no se permite otro ingreso durante 24 horas desde el último intento.')
            return
    allow_login = args.login
    next_run = datetime.now(TZ)
    if args.watch:
        state = api(config, secret, '/api/bank-sync/santander/status')
        if state['status'] in ('success', 'partial') and state.get('observedAt'):
            next_run = (datetime.fromisoformat(state['observedAt'].replace('Z', '+00:00')).astimezone(TZ)
                        + timedelta(days=1)).replace(hour=6, minute=0, second=0, microsecond=0)
        elif state['status'] == 'error':
            next_run = datetime.max.replace(tzinfo=TZ)
    notified = False
    while True:
        if read_state().get('paused') and not allow_login:
            print('Conector pausado. Cerrando la sesión local sin nuevos ingresos.', flush=True)
            return
        config, secret = configuration()
        if allow_login and not ready(config):
            if not notified:
                api(config, secret, '/api/bank-sync/santander', {'status': 'waiting_credentials'})
                print('Esperando RUT y clave en .env.santander, o SANTANDER_MANUAL_LOGIN=true.', flush=True)
                notified = True
            if not args.watch:
                return
            time.sleep(10)
            continue
        now = datetime.now(TZ)
        try:
            requested = api(config, secret, '/api/bank-sync/santander/job')['requested']
        except (urllib.error.URLError, TimeoutError):
            if not args.watch:
                raise
            # Docker may restart; keep waiting without making more bank logins.
            time.sleep(10)
            continue
        if requested or now >= next_run:
            if attempt(config, secret, allow_login):
                next_run = (now + timedelta(days=1)).replace(hour=6, minute=0, second=0, microsecond=0)
            else:
                # Never retry invalid bank credentials in a loop.
                next_run = datetime.max.replace(tzinfo=TZ)
            allow_login = False
        if not args.watch:
            break
        time.sleep(10)


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        pass
    except Exception:
        print('El conector local no pudo iniciar. Comprueba Docker, dependencias y .env.dashboard.', file=sys.stderr)
        sys.exit(1)
