const API_BASE = '/api/memos';

const COLOR_MAP = {
    '#FFD700': 'yellow',
    '#98FB98': 'green',
    '#87CEEB': 'blue',
    '#FFB6C1': 'pink',
    '#FFFFFF': 'white'
};

let memos = [];
let deleteMemoId = null;
let editingMemo = null;
let searchTimeout = null;

document.addEventListener('DOMContentLoaded', () => {
    initEventListeners();
    loadMemos();
});

function initEventListeners() {
    document.getElementById('addBtn').addEventListener('click', showAddForm);
    document.getElementById('closeAddForm').addEventListener('click', hideAddForm);
    document.getElementById('submitBtn').addEventListener('click', addMemo);
    document.getElementById('searchInput').addEventListener('input', handleSearch);
    
    document.querySelectorAll('.color-option').forEach(option => {
        option.addEventListener('click', (e) => {
            document.querySelectorAll('.color-option').forEach(o => o.classList.remove('selected'));
            option.classList.add('selected');
            option.querySelector('input').checked = true;
        });
    });

    document.getElementById('cancelDelete').addEventListener('click', hideConfirmModal);
    document.getElementById('confirmDelete').addEventListener('click', confirmDelete);
}

async function loadMemos(search = '') {
    try {
        const url = search ? `${API_BASE}?search=${encodeURIComponent(search)}` : API_BASE;
        const response = await fetch(url);
        memos = await response.json();
        renderMemos();
    } catch (error) {
        console.error('加载备忘失败:', error);
    }
}

function renderMemos() {
    const container = document.getElementById('memosContainer');
    
    if (memos.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                <div class="icon">📝</div>
                <p>暂无备忘，点击右上角"新建备忘"开始吧！</p>
            </div>
        `;
        return;
    }

    container.innerHTML = memos.map(memo => createMemoCard(memo)).join('');
    
    memos.forEach(memo => {
        bindMemoEvents(memo.id);
    });
}

function createMemoCard(memo) {
    const isPinned = memo.pinned === 1;
    const time = formatTime(memo.updated_at);
    const colorClass = COLOR_MAP[memo.color] || 'yellow';
    
    return `
        <div class="memo-card ${colorClass} ${isPinned ? 'pinned' : ''}" data-id="${memo.id}">
            <div class="memo-title" data-id="${memo.id}">${escapeHtml(memo.title)}</div>
            <input type="text" class="memo-title-input" data-id="${memo.id}" value="${escapeHtml(memo.title)}" maxlength="100">
            <div class="memo-content" data-id="${memo.id}">${escapeHtml(memo.content || '')}</div>
            <textarea class="memo-content-textarea" data-id="${memo.id}">${escapeHtml(memo.content || '')}</textarea>
            <div class="memo-actions">
                <button class="pin-btn ${isPinned ? 'pinned' : ''}" data-id="${memo.id}">
                    ${isPinned ? '取消置顶' : '置顶'}
                </button>
                <button class="edit-btn" data-id="${memo.id}">编辑</button>
                <button class="save-btn" data-id="${memo.id}">保存</button>
                <button class="cancel-btn" data-id="${memo.id}">取消</button>
                <button class="delete-btn" data-id="${memo.id}">删除</button>
            </div>
            <div class="memo-time">更新于 ${time}</div>
        </div>
    `;
}

function bindMemoEvents(id) {
    const card = document.querySelector(`.memo-card[data-id="${id}"]`);
    if (!card) return;

    card.querySelector('.pin-btn').addEventListener('click', () => togglePin(id));
    card.querySelector('.edit-btn').addEventListener('click', () => startEdit(id));
    card.querySelector('.save-btn').addEventListener('click', () => saveEdit(id));
    card.querySelector('.cancel-btn').addEventListener('click', () => cancelEdit(id));
    card.querySelector('.delete-btn').addEventListener('click', () => showDeleteConfirm(id));
}

function showAddForm() {
    document.getElementById('addForm').classList.remove('hidden');
    document.getElementById('newTitle').focus();
}

function hideAddForm() {
    document.getElementById('addForm').classList.add('hidden');
    document.getElementById('newTitle').value = '';
    document.getElementById('newContent').value = '';
}

async function addMemo() {
    const title = document.getElementById('newTitle').value.trim();
    const content = document.getElementById('newContent').value;
    const color = document.querySelector('input[name="color"]:checked').value;

    if (!title) {
        alert('请输入标题');
        return;
    }

    try {
        const response = await fetch(API_BASE, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title, content, color })
        });
        
        if (response.ok) {
            hideAddForm();
            loadMemos();
        }
    } catch (error) {
        console.error('添加备忘失败:', error);
    }
}

async function togglePin(id) {
    const memo = memos.find(m => m.id === id);
    if (!memo) return;

    try {
        await fetch(`${API_BASE}/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pinned: memo.pinned !== 1 })
        });
        loadMemos(document.getElementById('searchInput').value);
    } catch (error) {
        console.error('更新置顶失败:', error);
    }
}

function startEdit(id) {
    if (editingMemo && editingMemo !== id) {
        cancelEdit(editingMemo);
    }
    editingMemo = id;
    
    const card = document.querySelector(`.memo-card[data-id="${id}"]`);
    card.querySelector('.memo-title').classList.add('editing');
    card.querySelector('.memo-title-input').classList.add('editing');
    card.querySelector('.memo-content').classList.add('editing');
    card.querySelector('.memo-content-textarea').classList.add('editing');
    card.querySelector('.edit-btn').classList.add('editing');
    card.querySelector('.save-btn').classList.add('editing');
    card.querySelector('.cancel-btn').classList.add('editing');
    card.querySelector('.memo-title-input').focus();
}

async function saveEdit(id) {
    const card = document.querySelector(`.memo-card[data-id="${id}"]`);
    const title = card.querySelector('.memo-title-input').value.trim();
    const content = card.querySelector('.memo-content-textarea').value;

    if (!title) {
        alert('标题不能为空');
        return;
    }

    try {
        await fetch(`${API_BASE}/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title, content })
        });
        
        editingMemo = null;
        loadMemos(document.getElementById('searchInput').value);
    } catch (error) {
        console.error('保存失败:', error);
    }
}

function cancelEdit(id) {
    const memo = memos.find(m => m.id === id);
    if (!memo) return;

    const card = document.querySelector(`.memo-card[data-id="${id}"]`);
    card.querySelector('.memo-title').classList.remove('editing');
    card.querySelector('.memo-title-input').classList.remove('editing');
    card.querySelector('.memo-content').classList.remove('editing');
    card.querySelector('.memo-content-textarea').classList.remove('editing');
    card.querySelector('.edit-btn').classList.remove('editing');
    card.querySelector('.save-btn').classList.remove('editing');
    card.querySelector('.cancel-btn').classList.remove('editing');
    
    card.querySelector('.memo-title-input').value = memo.title;
    card.querySelector('.memo-content-textarea').value = memo.content || '';
    
    editingMemo = null;
}

function showDeleteConfirm(id) {
    deleteMemoId = id;
    document.getElementById('confirmModal').classList.remove('hidden');
}

function hideConfirmModal() {
    deleteMemoId = null;
    document.getElementById('confirmModal').classList.add('hidden');
}

async function confirmDelete() {
    if (!deleteMemoId) return;

    try {
        await fetch(`${API_BASE}/${deleteMemoId}`, { method: 'DELETE' });
        hideConfirmModal();
        loadMemos(document.getElementById('searchInput').value);
    } catch (error) {
        console.error('删除失败:', error);
    }
}

function handleSearch(e) {
    const query = e.target.value;
    
    if (searchTimeout) {
        clearTimeout(searchTimeout);
    }
    
    searchTimeout = setTimeout(() => {
        loadMemos(query);
    }, 300);
}

function formatTime(timestamp) {
    const date = new Date(timestamp);
    const now = new Date();
    const diff = now - date;
    
    if (diff < 60000) return '刚刚';
    if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`;
    
    return date.toLocaleDateString('zh-CN', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}
