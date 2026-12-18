# -*- coding: utf-8 -*-
"""Read-only reconstructie van het Actual-budget uit de CRDT-berichten.

De berichten in group-*.sqlite zijn onversleutelde protobuf 'Message'
(dataset, row, column, value). Dit script decodeert ze zonder de Actual API
en zonder wachtwoord, puur om te controleren wat er in het budget staat.
"""
import json
import pathlib
import sqlite3
import struct
import sys

USER_FILES = pathlib.Path('actual/actual-data/user-files')
_budgetbestanden = sorted(USER_FILES.glob('group-*.sqlite'))
DEFAULT_DB = _budgetbestanden[0] if _budgetbestanden else USER_FILES / 'group.sqlite'


def read_varint(buf, pos):
    result = 0
    shift = 0
    while True:
        byte = buf[pos]
        pos += 1
        result |= (byte & 0x7F) << shift
        if not byte & 0x80:
            return result, pos
        shift += 7


def decode_message(buf):
    """Decodeer een Actual CRDT Message in een dict met veldnummers."""
    fields = {}
    pos = 0
    while pos < len(buf):
        key, pos = read_varint(buf, pos)
        field, wire = key >> 3, key & 7
        if wire == 2:
            length, pos = read_varint(buf, pos)
            raw = buf[pos:pos + length]
            pos += length
            try:
                fields[field] = raw.decode('utf-8')
            except UnicodeDecodeError:
                fields[field] = {'__bytes__': raw.hex()}
        elif wire == 0:
            value, pos = read_varint(buf, pos)
            fields[field] = value
        elif wire == 1:
            fields[field] = struct.unpack('<d', buf[pos:pos + 8])[0]
            pos += 8
        elif wire == 5:
            fields[field] = struct.unpack('<f', buf[pos:pos + 4])[0]
            pos += 4
        else:
            raise ValueError(f'onbekende wiretype {wire} op veld {field}')
    return fields


def load_messages(db_path):
    con = sqlite3.connect(f'file:{db_path.as_posix()}?mode=ro', uri=True)
    try:
        rows = list(con.execute(
            'select timestamp, is_encrypted, content from messages_binary'))
    finally:
        con.close()
    out = []
    for timestamp, is_encrypted, content in rows:
        if is_encrypted:
            raise SystemExit('Berichten zijn versleuteld; dit script stopt.')
        out.append((timestamp, decode_message(bytes(content))))
    return out


def main():
    db_path = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_DB
    messages = load_messages(db_path)
    print('berichten:', len(messages))
    rows = {}
    for timestamp, msg in messages:
        dataset = msg.get(1)
        row_id = msg.get(2)
        column = msg.get(3)
        value = msg.get(4)
        stamp = msg.get(5)
        key = (dataset, row_id)
        cell = rows.setdefault(key, {})
        prev = cell.get(column)
        order = (stamp if isinstance(stamp, int) else -1, timestamp)
        if prev is None or order >= prev[0]:
            cell[column] = (order, value)
    plain = {k: {c: v for c, (_, v) in cell.items()} for k, cell in rows.items()}

    def val(raw, column=''):
        if not isinstance(raw, str) or len(raw) < 2:
            return raw
        kind, payload = raw[0], raw[2:]
        if kind == 'N':
            number = int(payload)
            money = column in ('amount', 'starting_balance', 'balance')
            return number / 100 if money else number
        if kind == 'J':
            try:
                return json.loads(payload)
            except json.JSONDecodeError:
                return payload
        return payload

    def raw_cell(cell):
        return {c: v for c, (_order, v) in cell.items()}

    print('\n=== ruwe voorbeeldrijen (transactions, met type-prefix) ===')
    shown = 0
    keys_seen = {}
    for (ds, row_id), cell in rows.items():
        if ds != 'transactions':
            continue
        values = [v for _order, v in cell.values()]
        prefixes = {str(v)[:1] for v in values if isinstance(v, str)}
        if prefixes <= {'S'}:
            continue
        print(json.dumps({c: v for c, (_o, v) in cell.items()}, ensure_ascii=False, sort_keys=True)[:1200])
        shown += 1
        if shown >= 2:
            break

    for dataset in ('accounts', 'banks'):
        print(f'\n=== {dataset} ===')
        for (ds, row_id), cell in plain.items():
            if ds != dataset:
                continue
            data = {c: val(v, c) for c, v in cell.items()}
            if data.get('tombstone') in (1, 'true', True):
                continue
            print(row_id, json.dumps(data, ensure_ascii=False, sort_keys=True))

    txs = []
    for (ds, row_id), cell in plain.items():
        if ds != 'transactions':
            continue
        data = {c: val(v, c) for c, v in cell.items()}
        if data.get('tombstone') in (1, 'true', True):
            continue
        data['_id'] = row_id
        txs.append(data)
    if txs:
        columns = sorted({k for t in txs for k in t})
        print('\n=== transactions kolommen ===')
        print(', '.join(columns))
        print('aantal:', len(txs))
        undated = [t for t in txs if not t.get('date')]
        print('zonder datum:', len(undated))
        uncat = [t for t in txs if not t.get('category')]
        print('zonder categorie:', len(uncat))
        parents = {t.get('parent_id') for t in txs if t.get('parent_id')}
        print('met parent_id:', len([t for t in txs if t.get('parent_id')]))
        print('\n=== oudste 8 ===')
        for t in sorted(txs, key=lambda x: str(x.get('date')))[:8]:
            print(json.dumps(t, ensure_ascii=False, sort_keys=True))
        print('\n=== nieuwste 5 ===')
        for t in sorted(txs, key=lambda x: str(x.get('date')))[-5:]:
            print(json.dumps(t, ensure_ascii=False, sort_keys=True))
        print('\n=== zonder categorie, eerste 15 ===')
        for t in uncat[:15]:
            keep = {k: t.get(k) for k in (
                'date', 'amount', 'payee', 'imported_payee', 'account',
                'notes', 'imported_id', 'cleared', 'starting_balance_flag')}
            print(json.dumps(keep, ensure_ascii=False, sort_keys=True))


if __name__ == '__main__':
    main()
