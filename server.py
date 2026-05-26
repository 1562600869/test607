#!/usr/bin/env python3
import sqlite3
import json
import os
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

DB_PATH = 'memos.db'

ALLOWED_COLORS = {'#FFD700', '#98FB98', '#87CEEB', '#FFB6C1', '#FFFFFF'}

def init_db():
    conn = sqlite3.connect(DB_PATH)
    c = conn.cursor()
    c.execute('''CREATE TABLE IF NOT EXISTS memos
                 (id INTEGER PRIMARY KEY AUTOINCREMENT,
                  title TEXT NOT NULL,
                  content TEXT,
                  color TEXT DEFAULT '#FFD700',
                  pinned INTEGER DEFAULT 0,
                  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)''')
    conn.commit()
    conn.close()

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

class MemoHandler(BaseHTTPRequestHandler):
    def send_json(self, data, status=200):
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()
        self.wfile.write(json.dumps(data, ensure_ascii=False).encode('utf-8'))

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        
        if parsed.path == '/':
            self.serve_file('index.html', 'text/html; charset=utf-8')
            return
        if parsed.path == '/style.css':
            self.serve_file('style.css', 'text/css; charset=utf-8')
            return
        if parsed.path == '/app.js':
            self.serve_file('app.js', 'application/javascript; charset=utf-8')
            return
        
        if parsed.path == '/api/memos':
            query = parse_qs(parsed.query)
            search = query.get('search', [None])[0]
            
            conn = get_db()
            c = conn.cursor()
            
            if search:
                keyword_escaped = search.replace('%', '\%').replace('_', '\_')
                c.execute('''SELECT * FROM memos 
                            WHERE title LIKE ? ESCAPE '\' OR content LIKE ? ESCAPE '\'
                            ORDER BY pinned DESC, updated_at DESC''',
                         (f'%{keyword_escaped}%', f'%{keyword_escaped}%'))
            else:
                c.execute('SELECT * FROM memos ORDER BY pinned DESC, updated_at DESC')
            
            memos = [dict(row) for row in c.fetchall()]
            conn.close()
            self.send_json(memos)
            return
        
        self.send_response(404)
        self.end_headers()

    def serve_file(self, filename, content_type):
        if os.path.exists(filename):
            with open(filename, 'r', encoding='utf-8') as f:
                content = f.read()
            self.send_response(200)
            self.send_header('Content-Type', content_type)
            self.end_headers()
            self.wfile.write(content.encode('utf-8'))
        else:
            self.send_response(404)
            self.end_headers()

    def do_POST(self):
        if self.path == '/api/memos':
            content_length = int(self.headers['Content-Length'])
            post_data = json.loads(self.rfile.read(content_length).decode('utf-8'))
            
            title = post_data.get('title', '').strip()
            if not title:
                self.send_json({'error': '标题不能为空'}, 400)
                return
            
            content = post_data.get('content', '')
            color = post_data.get('color', '#FFD700')
            if color not in ALLOWED_COLORS:
                self.send_json({'error': '不支持的颜色值'}, 400)
                return
            
            conn = get_db()
            c = conn.cursor()
            c.execute('''INSERT INTO memos (title, content, color)
                        VALUES (?, ?, ?)''', (title, content, color))
            memo_id = c.lastrowid
            conn.commit()
            
            c.execute('SELECT * FROM memos WHERE id = ?', (memo_id,))
            memo = dict(c.fetchone())
            conn.close()
            
            self.send_json(memo)
            return
        
        self.send_response(404)
        self.end_headers()

    def do_PUT(self):
        parsed = urlparse(self.path)
        if parsed.path.startswith('/api/memos/'):
            memo_id = int(parsed.path.split('/')[-1])
            
            content_length = int(self.headers['Content-Length'])
            put_data = json.loads(self.rfile.read(content_length).decode('utf-8'))
            
            conn = get_db()
            c = conn.cursor()
            
            if 'title' in put_data:
                title = put_data['title'].strip()
                if not title:
                    conn.close()
                    self.send_json({'error': '标题不能为空'}, 400)
                    return
                c.execute('UPDATE memos SET title = ? WHERE id = ?', (title, memo_id))
            
            if 'content' in put_data:
                c.execute('UPDATE memos SET content = ? WHERE id = ?', (put_data['content'], memo_id))
            
            if 'color' in put_data:
                if put_data['color'] not in ALLOWED_COLORS:
                    conn.close()
                    self.send_json({'error': '不支持的颜色值'}, 400)
                    return
                c.execute('UPDATE memos SET color = ? WHERE id = ?', (put_data['color'], memo_id))
            
            if 'pinned' in put_data:
                pinned = 1 if put_data['pinned'] else 0
                c.execute('UPDATE memos SET pinned = ? WHERE id = ?', (pinned, memo_id))
            
            c.execute('UPDATE memos SET updated_at = CURRENT_TIMESTAMP WHERE id = ?', (memo_id,))
            conn.commit()
            
            c.execute('SELECT * FROM memos WHERE id = ?', (memo_id,))
            row = c.fetchone()
            conn.close()
            
            if row:
                self.send_json(dict(row))
            else:
                self.send_json({'error': '备忘录不存在'}, 404)
            return
        
        self.send_response(404)
        self.end_headers()

    def do_DELETE(self):
        parsed = urlparse(self.path)
        if parsed.path.startswith('/api/memos/'):
            memo_id = int(parsed.path.split('/')[-1])
            
            conn = get_db()
            c = conn.cursor()
            c.execute('DELETE FROM memos WHERE id = ?', (memo_id,))
            conn.commit()
            affected = c.rowcount
            conn.close()
            
            if affected:
                self.send_json({'success': True})
            else:
                self.send_json({'error': '备忘录不存在'}, 404)
            return
        
        self.send_response(404)
        self.end_headers()

    def log_message(self, format, *args):
        pass

if __name__ == '__main__':
    init_db()
    server = HTTPServer(('localhost', 8080), MemoHandler)
    print('备忘录服务已启动: http://localhost:8080')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\n服务已停止')
        server.shutdown()
