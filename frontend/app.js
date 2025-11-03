// Configuration - Replace with your actual AWS configuration
const CONFIG = {
    region: 'us-east-1', // Replace with your region
    userPoolId: 'us-east-1_KIDNUvlCX', // Replace with your User Pool ID
    userPoolWebClientId: '76e59nc3ekg1619mdg8na31afb', // Replace with your Client ID
    identityPoolId: 'us-east-1:9c355cdc-7be2-466d-9366-bb216e69f6d5', // Replace with your Identity Pool ID
    apiBaseUrl: 'https://xclrs7i255.execute-api.us-east-1.amazonaws.com/prod' // Replace with your API Gateway URL
};

// Global variables
let currentUser = null;
let authToken = null;
let tasks = [];
let filteredTasks = [];
let isEditMode = false;
let currentTaskId = null;

// AWS Configuration
AWS.config.region = CONFIG.region;

// Cognito User Pool setup
const userPool = new AmazonCognitoIdentity.CognitoUserPool({
    UserPoolId: CONFIG.userPoolId,
    ClientId: CONFIG.userPoolWebClientId
});

// DOM Elements
const authContainer = document.getElementById('auth-container');
const appContainer = document.getElementById('app-container');
const authForm = document.getElementById('auth-form');
const taskModal = document.getElementById('task-modal');
const taskForm = document.getElementById('task-form');
const taskList = document.getElementById('task-list');
const loading = document.getElementById('loading');

// Switch between Login and Sign Up forms
const authSwitchLink = document.getElementById("auth-switch-link");
const authTitle = document.getElementById("auth-title");
const authSubmitBtn = document.getElementById("auth-submit-btn");
const nameGroup = document.getElementById("name-group");
const confirmPasswordGroup = document.getElementById("confirm-password-group");

let isSignUp = false; // Track mode

authSwitchLink.addEventListener("click", (e) => {
    e.preventDefault();

    if (isSignUp) {
        // Switch to Login
        isSignUp = false;
        authTitle.textContent = "Login";
        authSubmitBtn.textContent = "Login";
        authSwitchLink.textContent = "Sign up";
        document.getElementById("auth-switch-text").textContent = "Don't have an account?";
        nameGroup.style.display = "none";
        confirmPasswordGroup.style.display = "none";
    } else {
        // Switch to Sign Up
        isSignUp = true;
        authTitle.textContent = "Sign Up";
        authSubmitBtn.textContent = "Sign Up";
        authSwitchLink.textContent = "Login";
        document.getElementById("auth-switch-text").textContent = "Already have an account?";
        nameGroup.style.display = "block";
        confirmPasswordGroup.style.display = "block";
    }
});


// Initialize application
document.addEventListener('DOMContentLoaded', function() {
    initializeApp();
    setupEventListeners();
    checkAuthStatus();
});

function initializeApp() {
    console.log('Initializing Cloud Task Management System...');
    // Set minimum date to today for due date input
    const dueDateInput = document.getElementById('task-due-date');
    const now = new Date();
    const localDateTime = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    dueDateInput.min = localDateTime;
}

function setupEventListeners() {
    // Authentication events
    authForm.addEventListener('submit', handleAuthSubmit);
    document.getElementById('auth-switch-link').addEventListener('click', toggleAuthMode);
    document.getElementById('logout-btn').addEventListener('click', handleLogout);

    // Task management events
    document.getElementById('new-task-btn').addEventListener('click', () => openTaskModal());
    document.getElementById('modal-close').addEventListener('click', closeTaskModal);
    document.getElementById('cancel-btn').addEventListener('click', closeTaskModal);
    taskForm.addEventListener('submit', handleTaskSubmit);

    // Filter and search events
    document.getElementById('status-filter').addEventListener('change', filterTasks);
    document.getElementById('priority-filter').addEventListener('change', filterTasks);
    document.getElementById('search-input').addEventListener('input', searchTasks);
    document.getElementById('refresh-btn').addEventListener('click', loadTasks);

    // Modal click outside to close
    taskModal.addEventListener('click', function(e) {
        if (e.target === taskModal) {
            closeTaskModal();
        }
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', function(e) {
        // Escape to close modal
        if (e.key === 'Escape' && taskModal.style.display === 'block') {
            closeTaskModal();
        }
        // Ctrl+N for new task
        if (e.ctrlKey && e.key === 'n' && appContainer.style.display !== 'none') {
            e.preventDefault();
            openTaskModal();
        }
    });
}

function checkAuthStatus() {
    const cognitoUser = userPool.getCurrentUser();
    if (cognitoUser) {
        cognitoUser.getSession((err, session) => {
            if (err || !session.isValid()) {
                console.log('Session invalid:', err);
                showAuthContainer();
            } else {
                authToken = session.getIdToken().getJwtToken();
                currentUser = cognitoUser;
                showAppContainer();
                document.getElementById('user-email').textContent = cognitoUser.getUsername();
                loadTasks();
                
                // Setup auto-refresh every 30 seconds
                setInterval(loadTasks, 30000);
            }
        });
    } else {
        showAuthContainer();
    }
}

function toggleAuthMode(e) {
    e.preventDefault();
    const isLogin = document.getElementById('auth-title').textContent === 'Login';
    
    if (isLogin) {
        // Switch to signup
        document.getElementById('auth-title').textContent = 'Sign Up';
        document.getElementById('name-group').style.display = 'block';
        document.getElementById('confirm-password-group').style.display = 'block';
        document.getElementById('auth-submit-btn').innerHTML = '<i class="fas fa-user-plus"></i> Sign Up';
        document.getElementById('auth-switch-text').textContent = 'Already have an account?';
        document.getElementById('auth-switch-link').textContent = 'Login';
    } else {
        // Switch to login
        document.getElementById('auth-title').textContent = 'Login';
        document.getElementById('name-group').style.display = 'none';
        document.getElementById('confirm-password-group').style.display = 'none';
        document.getElementById('auth-submit-btn').innerHTML = '<i class="fas fa-sign-in-alt"></i> Login';
        document.getElementById('auth-switch-text').textContent = "Don't have an account?";
        document.getElementById('auth-switch-link').textContent = 'Sign up';
    }
    
    // Clear form
    authForm.reset();
}

async function handleAuthSubmit(e) {
    e.preventDefault();
    
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    const isLogin = document.getElementById('auth-title').textContent === 'Login';
    
    const submitBtn = document.getElementById('auth-submit-btn');
    const originalText = submitBtn.innerHTML;
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Please wait...';
    
    try {
        if (isLogin) {
            await handleLogin(email, password);
        } else {
            const name = document.getElementById('name').value.trim();
            const confirmPassword = document.getElementById('confirm-password').value;
            await handleSignup(email, password, name, confirmPassword);
        }
    } catch (error) {
        console.error('Auth error:', error);
        showToast('error', error.message || 'Authentication failed');
        submitBtn.disabled = false;
        submitBtn.innerHTML = originalText;
    }
}

function handleLogin(email, password) {
    return new Promise((resolve, reject) => {
        const authenticationData = {
            Username: email,
            Password: password,
        };
        
        const authenticationDetails = new AmazonCognitoIdentity.AuthenticationDetails(authenticationData);
        
        const userData = {
            Username: email,
            Pool: userPool,
        };
        
        const cognitoUser = new AmazonCognitoIdentity.CognitoUser(userData);
        
        cognitoUser.authenticateUser(authenticationDetails, {
            onSuccess: function (result) {
                authToken = result.getIdToken().getJwtToken();
                currentUser = cognitoUser;
                showAppContainer();
                document.getElementById('user-email').textContent = email;
                showToast('success', 'Login successful!');
                loadTasks();
                resolve(result);
            },
            onFailure: function (err) {
                reject(err);
            },
        });
    });
}

function handleSignup(email, password, name, confirmPassword) {
    return new Promise((resolve, reject) => {
        if (password !== confirmPassword) {
            reject(new Error('Passwords do not match'));
            return;
        }
        
        if (password.length < 8) {
            reject(new Error('Password must be at least 8 characters long'));
            return;
        }
        
        const attributeList = [];
        
        const dataEmail = {
            Name: 'email',
            Value: email,
        };
        
        const dataName = {
            Name: 'name',
            Value: name,
        };
        
        attributeList.push(new AmazonCognitoIdentity.CognitoUserAttribute(dataEmail));
        attributeList.push(new AmazonCognitoIdentity.CognitoUserAttribute(dataName));
        
        userPool.signUp(email, password, attributeList, null, function (err, result) {
            if (err) {
                reject(err);
                return;
            }
            
            showToast('success', 'Account created! Please check your email for verification.');
            
            // Auto switch to login after signup
            setTimeout(() => {
                toggleAuthMode({ preventDefault: () => {} });
                document.getElementById('email').value = email;
            }, 2000);
            
            resolve(result);
        });
    });
}

function handleLogout() {
    if (currentUser) {
        currentUser.signOut();
        currentUser = null;
        authToken = null;
        tasks = [];
        filteredTasks = [];
        showAuthContainer();
        showToast('info', 'Logged out successfully');
    }
}

function showAuthContainer() {
    authContainer.style.display = 'flex';
    appContainer.style.display = 'none';
}

function showAppContainer() {
    authContainer.style.display = 'none';
    appContainer.style.display = 'block';
}

// Task Management Functions
async function loadTasks() {
    if (!authToken) return;
    
    showLoading(true);
    
    try {
        const response = await fetch(
            // Use the CONFIG variable here for consistency and easy updates
            `${CONFIG.apiBaseUrl}/tasks`, 
        {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${authToken}`,
                'Content-Type': 'application/json',
            },
        }
);

        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json();
        tasks = data.tasks || [];
        filteredTasks = [...tasks];
        renderTasks();
        updateProgressBar();
        
    } catch (error) {
        console.error('Error loading tasks:', error);
        showToast('error', 'Failed to load tasks. Please try again.');
    } finally {
        showLoading(false);
    }
}

function renderTasks() {
    const taskListElement = document.getElementById('task-list');
    
    if (filteredTasks.length === 0) {
        taskListElement.innerHTML = `
            <div class="empty-state">
                <i class="fas fa-tasks"></i>
                <h3>No tasks found</h3>
                <p>${tasks.length === 0 ? 'Create your first task to get started!' : 'Try adjusting your filters.'}</p>
            </div>
        `;
        return;
    }
    
    taskListElement.innerHTML = filteredTasks
        .sort((a, b) => {
            // Sort by priority (high > medium > low), then by due date
            const priorityOrder = { 'high': 3, 'medium': 2, 'low': 1 };
            const priorityDiff = priorityOrder[b.priority] - priorityOrder[a.priority];
            
            if (priorityDiff !== 0) return priorityDiff;
            
            return new Date(a.dueDate) - new Date(b.dueDate);
        })
        .map(task => createTaskCard(task))
        .join('');
}

function createTaskCard(task) {
    // 🧠 Handle missing fields gracefully
    const title = escapeHtml(task.title || "Untitled Task");
    const description = escapeHtml(task.description || "No description provided");
    const priority = task.priority || "low";
    const status = task.status || "pending";

    // 🕒 Safe due date parsing
    let formattedDueDate = "No due date";
    let isOverdue = false;
    let isDueSoon = false;

    if (task.dueDate) {
        const dueDate = new Date(task.dueDate);
        if (!isNaN(dueDate)) {
            const now = new Date();
            const timeDiff = dueDate - now;

            isOverdue = dueDate < now && status !== "completed";
            isDueSoon = !isOverdue && timeDiff <= 24 * 60 * 60 * 1000; // within 24 hours

            formattedDueDate =
                dueDate.toLocaleDateString() +
                " " +
                dueDate.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        }
    }

    const dueDateClass = isOverdue ? "overdue" : isDueSoon ? "due-soon" : "";

    // 🪄 Return card template
    return `
        <div class="task-card priority-${priority} status-${status}">
            <div class="task-header">
                <h3 class="task-title">${title}</h3>
                <span class="task-priority priority-${priority}">${priority}</span>
            </div>
            <p class="task-description">${description}</p>
            <div class="task-meta">
                <div class="task-due-date ${dueDateClass}">
                    <i class="fas fa-calendar-alt"></i>
                    ${formattedDueDate}
                    ${isOverdue
                        ? '<i class="fas fa-exclamation-triangle" style="color:red;" title="Overdue"></i>'
                        : isDueSoon
                        ? '<i class="fas fa-clock" style="color:gold;" title="Due soon"></i>'
                        : ''}
                </div>
                <span class="task-status status-${status}">${status.replace("-", " ")}</span>
            </div>
            <div class="task-actions">
                ${status !== "completed"
                    ? `<button class="btn btn-sm btn-success" onclick="updateTaskStatus('${task.taskId}', 'completed')">
                        <i class="fas fa-check"></i> Complete
                    </button>`
                    : ""}
                <button class="btn btn-sm btn-warning" onclick="editTask('${task.taskId}')">
                    <i class="fas fa-edit"></i> Edit
                </button>
                <button class="btn btn-sm btn-danger" onclick="deleteTask('${task.taskId}')">
                    <i class="fas fa-trash"></i> Delete
                </button>
            </div>
        </div>
    `;
}


function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function openTaskModal(task = null) {
    isEditMode = !!task;
    currentTaskId = task ? task.taskId : null;

    const modalTitle = document.getElementById('modal-title');
    const saveBtn = document.getElementById('save-task-btn');
    const titleInput = document.getElementById('task-title');
    const descInput = document.getElementById('task-description');
    const priorityInput = document.getElementById('task-priority');
    const statusInput = document.getElementById('task-status');
    const dueDateInput = document.getElementById('task-due-date');

    modalTitle.textContent = isEditMode ? 'Edit Task' : 'Create New Task';
    saveBtn.innerHTML = isEditMode
        ? '<i class="fas fa-save"></i> Update Task'
        : '<i class="fas fa-plus"></i> Create Task';

    if (isEditMode) {
        // Populate form safely
        titleInput.value = task.title || '';
        descInput.value = task.description || '';
        priorityInput.value = task.priority || 'medium';
        statusInput.value = task.status || 'pending';

        // --- Universal safe dueDate parsing ---
        console.log("Editing task dueDate:", task.dueDate);

        const rawDueDate = task.dueDate || '';
        const dueDateStr = String(rawDueDate).trim().toLowerCase();

        if (dueDateStr && dueDateStr !== 'null' && dueDateStr !== 'undefined') {
            const dueDate = new Date(rawDueDate);
            if (!isNaN(dueDate.getTime())) {
                const localDateTime = new Date(
                    dueDate.getTime() - dueDate.getTimezoneOffset() * 60000
                )
                    .toISOString()
                    .slice(0, 16);
                dueDateInput.value = localDateTime;
            } else {
                console.warn("Invalid task due date:", task.dueDate);
                dueDateInput.value = '';
            }
        } else {
            dueDateInput.value = '';
        }
    } else {
        // New task defaults
        taskForm.reset();
        statusInput.value = 'pending';

        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        const localDateTime = new Date(
            tomorrow.getTime() - tomorrow.getTimezoneOffset() * 60000
        )
            .toISOString()
            .slice(0, 16);
        dueDateInput.value = localDateTime;
    }

    taskModal.style.display = 'block';
    titleInput.focus();
}


function closeTaskModal() {
    taskModal.style.display = 'none';
    taskForm.reset();
    isEditMode = false;
    currentTaskId = null;
}

async function handleTaskSubmit(e) {
    e.preventDefault();
    
    const formData = new FormData(taskForm);
    const taskData = {
        title: formData.get('title').trim(),
        description: formData.get('description').trim(),
        priority: formData.get('priority'),
        dueDate: formData.get('dueDate'),
        status: formData.get('status')
    };
    
    // Validation
    if (!taskData.title || !taskData.description || !taskData.priority || !taskData.dueDate) {
        showToast('error', 'Please fill in all required fields');
        return;
    }
    
    const saveBtn = document.getElementById('save-task-btn');
    const originalText = saveBtn.innerHTML;
    saveBtn.disabled = true;
    saveBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving...';
    
    try {
        if (isEditMode) {
            await updateTask(currentTaskId, taskData);
            showToast('success', 'Task updated successfully!');
        } else {
            await createTask(taskData);
            showToast('success', 'Task created successfully!');
        }
        
        closeTaskModal();
        await loadTasks();
        
    } catch (error) {
        console.error('Error saving task:', error);
        showToast('error', error.message || 'Failed to save task');
    } finally {
        saveBtn.disabled = false;
        saveBtn.innerHTML = originalText;
    }
}

async function createTask(taskData) {
    const response = await fetch(`${CONFIG.apiBaseUrl}/tasks`, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${authToken}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(taskData),
    });
    
    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to create task');
    }
    
    return response.json();
}

async function updateTask(taskId, taskData) {
    const response = await fetch(`${CONFIG.apiBaseUrl}/tasks/${taskId}`, {
        method: 'PUT',
        headers: {
            'Authorization': `Bearer ${authToken}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(taskData),
    });
    
    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to update task');
    }
    
    return response.json();
}

async function updateTaskStatus(taskId, status) {
    try {
        await updateTask(taskId, { status });
        showToast('success', `Task marked as ${status}!`);
        await loadTasks();
    } catch (error) {
        console.error('Error updating task status:', error);
        showToast('error', 'Failed to update task status');
    }
}

async function deleteTask(taskId) {
    if (!confirm('Are you sure you want to delete this task? This action cannot be undone.')) {
        return;
    }
    
    try {
        const response = await fetch(`${CONFIG.apiBaseUrl}/tasks/${taskId}`, {
            method: 'DELETE',
            headers: {
                'Authorization': `Bearer ${authToken}`,
                'Content-Type': 'application/json',
            },
        });
        
        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.error || 'Failed to delete task');
        }
        
        showToast('success', 'Task deleted successfully!');
        await loadTasks();
        
    } catch (error) {
        console.error('Error deleting task:', error);
        showToast('error', 'Failed to delete task');
    }
}

function editTask(taskId) {
    const task = tasks.find(t => t.taskId === taskId);

    if (!task) {
        console.error(`Task with ID ${taskId} not found.`);
        showToast('error', 'Cannot edit: task not found.');
        return;
    }

    // Ensure dueDate exists as string
    if (!task.dueDate) task.dueDate = '';

    console.log("editTask called with task:", task); // Debug API data

    openTaskModal(task);
}


// Filter and Search Functions
function filterTasks() {
    const statusFilter = document.getElementById('status-filter').value;
    const priorityFilter = document.getElementById('priority-filter').value;
    const searchQuery = document.getElementById('search-input').value.toLowerCase();
    
    filteredTasks = tasks.filter(task => {
        const matchesStatus = !statusFilter || task.status === statusFilter;
        const matchesPriority = !priorityFilter || task.priority === priorityFilter;
        const matchesSearch = !searchQuery || 
            task.title.toLowerCase().includes(searchQuery) ||
            task.description.toLowerCase().includes(searchQuery);
        
        return matchesStatus && matchesPriority && matchesSearch;
    });
    
    renderTasks();
}

function searchTasks() {
    // Debounce search
    clearTimeout(searchTasks.timeout);
    searchTasks.timeout = setTimeout(filterTasks, 300);
}

// Progress and Statistics
function updateProgressBar() {
    const totalTasks = tasks.length;
    const completedTasks = tasks.filter(task => task.status === 'completed').length;
    const progressPercentage = totalTasks > 0 ? (completedTasks / totalTasks) * 100 : 0;
    
    const progressFill = document.getElementById('progress-fill');
    const progressText = document.getElementById('progress-text');
    
    if (progressFill && progressText) {
        progressFill.style.width = `${progressPercentage}%`;
        progressText.textContent = `${completedTasks} of ${totalTasks} tasks completed (${Math.round(progressPercentage)}%)`;
    }
}

// Utility Functions
function showLoading(show) {
    loading.style.display = show ? 'block' : 'none';
}

function showToast(type, message) {
    // Remove existing toasts
    const existingToasts = document.querySelectorAll('.toast');
    existingToasts.forEach(toast => toast.remove());
    
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
        <div style="display: flex; align-items: center; gap: 10px;">
            <i class="fas fa-${getToastIcon(type)}"></i>
            <span>${message}</span>
        </div>
    `;
    
    document.body.appendChild(toast);
    
    // Show toast
    setTimeout(() => toast.classList.add('show'), 100);
    
    // Hide toast after 5 seconds
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 300);
    }, 5000);
}

function getToastIcon(type) {
    const icons = {
        'success': 'check-circle',
        'error': 'exclamation-circle',
        'warning': 'exclamation-triangle',
        'info': 'info-circle'
    };
    return icons[type] || 'info-circle';
}

// Auto-refresh and real-time features
function setupAutoRefresh() {
    // Check for updates every 30 seconds
    setInterval(async () => {
        if (authToken && appContainer.style.display !== 'none') {
            try {
                await loadTasks();
            } catch (error) {
                console.error('Auto-refresh failed:', error);
            }
        }
    }, 30000);
}

// Notification permissions (for future enhancement)
function requestNotificationPermission() {
    if ('Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission().then(permission => {
            if (permission === 'granted') {
                showToast('success', 'Notifications enabled! You will receive reminders for due tasks.');
            }
        });
    }
}

// Check for overdue tasks and show notifications
function checkOverdueTasks() {
    if ('Notification' in window && Notification.permission === 'granted') {
        const now = new Date();
        const overdueTasks = tasks.filter(task => {
            const dueDate = new Date(task.dueDate);
            return dueDate < now && task.status !== 'completed' && !task.notified;
        });
        
        overdueTasks.forEach(task => {
            new Notification('Task Overdue!', {
                body: `Task "${task.title}" was due on ${new Date(task.dueDate).toLocaleDateString()}`,
                icon: '/favicon.ico',
                tag: task.taskId
            });
            task.notified = true;
        });
    }
}

// Keyboard shortcuts
function setupKeyboardShortcuts() {
    document.addEventListener('keydown', function(e) {
        // Only process shortcuts when not typing in inputs
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
            return;
        }
        
        // Ctrl/Cmd + N for new task
        if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
            e.preventDefault();
            if (appContainer.style.display !== 'none') {
                openTaskModal();
            }
        }
        
        // Ctrl/Cmd + R for refresh
        if ((e.ctrlKey || e.metaKey) && e.key === 'r') {
            e.preventDefault();
            if (appContainer.style.display !== 'none') {
                loadTasks();
            }
        }
    });
}

// Initialize additional features
document.addEventListener('DOMContentLoaded', function() {
    setupAutoRefresh();
    setupKeyboardShortcuts();
    
    // Request notification permission after a short delay
    setTimeout(requestNotificationPermission, 3000);
    
    // Check for overdue tasks every minute
    setInterval(checkOverdueTasks, 60000);
});

// Export functions for global access (needed for onclick handlers in HTML)
window.editTask = editTask;
window.deleteTask = deleteTask;
window.updateTaskStatus = updateTaskStatus;