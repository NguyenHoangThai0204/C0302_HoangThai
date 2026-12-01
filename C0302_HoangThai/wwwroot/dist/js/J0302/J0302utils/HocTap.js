(() => {
    'use strict';

    const byId = id => document.getElementById('study-' + id);
    const storageKey = 'c0302.hoctap.vocabulary.v1';
    const sourceKey = 'c0302.hoctap.source';
    const initialData = JSON.parse(byId('initial-data').textContent);
    const modeButtons = [...document.querySelectorAll('[data-study-mode]')];
    const groupLists = document.querySelectorAll('[data-study-groups]');
    const rapidGroup = 'Kiểm tra';
    const roleInputs = [...document.querySelectorAll('[data-study-field]')];
    const wordValues = document.querySelectorAll('[data-study-word-field]');
    const wordInputs = {
        english: byId('word-answer-english'),
        meaning: byId('word-answer-meaning')
    };
    const englishSearch = byId('search-english');
    const meaningSearch = byId('search-meaning');
    const fields = {
        english: { label: 'Tiếng Anh', lang: 'en' },
        meaning: { label: 'Nghĩa tiếng Việt', lang: 'vi' },
        phonetics: { label: 'Phiên âm IPA' },
        vietnameseReading: { label: 'Cách đọc kiểu Việt', lang: 'vi' },
        partOfSpeech: { label: 'Từ loại' }
    };
    const fieldNames = Object.keys(fields);
    const wordSetSize = 20;
    const lookupPageSize = 20;
    const compactLayout = window.matchMedia('(max-width: 767.98px)');
    const clueFields = ['phonetics', 'vietnameseReading', 'partOfSpeech'];
    const presets = {
        vi: { english: 'answer', meaning: 'question' },
        en: { english: 'question', meaning: 'answer' },
        clues: { english: 'answer', meaning: 'answer', phonetics: 'show', vietnameseReading: 'show', partOfSpeech: 'show' }
    };
    const extraMeanings = [
        'ông nội', 'bà ngoại', 'anh trai', 'người bạn', 'hàng xóm', 'đồng nghiệp',
        'con đường', 'cửa sổ', 'chiếc ghế', 'quyển sách', 'bầu trời', 'khu vườn',
        'đi bộ', 'lắng nghe', 'sắp xếp', 'ghi chép', 'trả lời', 'chờ đợi',
        'yên tĩnh', 'thân thiện', 'sáng sủa', 'cẩn thận', 'đột nhiên', 'thường xuyên'
    ];

    function key(value) {
        return value.normalize('NFKC').toLowerCase().trim()
            .replace(/[’‘]/g, "'").replace(/\s+/g, ' ');
    }

    function meaningKeys(value) {
        return [key(value), ...value.split(/[,;/\n]+/).map(key)].filter(Boolean);
    }

    function groupLabel(group) {
        return group === rapidGroup ? 'Học gấp' : group;
    }

    function readSavedData() {
        try {
            const saved = JSON.parse(localStorage.getItem(storageKey));
            if (typeof saved?.fileName === 'string' && Array.isArray(saved.entries) &&
                saved.entries.length && saved.entries.every(entry =>
                    entry && fieldNames.every(name => typeof entry[name] === 'string') &&
                    entry.english && entry.meaning &&
                    (entry.group == null || (typeof entry.group === 'string' && entry.group.trim())))) {
                return { saved, active: localStorage.getItem(sourceKey) === 'import' };
            }
        } catch {
            // Có thể dùng bộ mặc định khi bộ nhớ trình duyệt không khả dụng.
        }
        return { saved: null, active: false };
    }

    let { saved: importedVocabulary, active: usingImport } = readSavedData();
    let vocabulary = usingImport ? importedVocabulary : initialData;
    const selectedGroups = { quiz: 'Học', words: 'Học' };
    let quizEntries = [];
    let wordEntries = [];
    let quiz = null;
    let mode = null;
    let wordPractice = null;
    let lookupPage = 0;

    function setFeedback(element, message = '', kind = '') {
        element.textContent = message;
        element.dataset.kind = kind;
        element.hidden = !message;
    }

    function setSource(useImport) {
        usingImport = useImport;
        vocabulary = usingImport ? importedVocabulary : initialData;
        let saved = true;
        try {
            if (usingImport) localStorage.setItem(storageKey, JSON.stringify(importedVocabulary));
            localStorage.setItem(sourceKey, usingImport ? 'import' : 'default');
        } catch {
            saved = false;
        }
        resetVocabulary();
        return saved;
    }

    function withoutVietnameseMarks(value) {
        return value.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
    }

    function lookupRank(value, query) {
        if (!query) return 0;
        if (value === query) return 0;
        if (value.startsWith(query)) return 1;
        return value.includes(query) ? 2 : Infinity;
    }

    function renderLookup() {
        const englishQuery = key(englishSearch.value);
        const meaningQuery = withoutVietnameseMarks(key(meaningSearch.value));
        const filtering = englishQuery || meaningQuery;
        const matches = filtering
            ? vocabulary.entries.map(entry => ({
                entry,
                rank: lookupRank(key(entry.english), englishQuery) +
                    lookupRank(withoutVietnameseMarks(key(entry.meaning)), meaningQuery)
            })).filter(({ rank }) => Number.isFinite(rank))
                .sort((first, second) => first.rank - second.rank)
                .map(({ entry }) => entry)
            : vocabulary.entries;
        byId('result-count').textContent = matches.length
            ? (filtering ? 'Tìm thấy ' + matches.length + ' kết quả' : matches.length + ' mục từ vựng')
            : 'Không tìm thấy từ vựng phù hợp.';
        const pageCount = Math.ceil(matches.length / lookupPageSize);
        lookupPage = Math.max(0, Math.min(lookupPage, pageCount - 1));
        const start = lookupPage * lookupPageSize;
        const rows = document.createDocumentFragment();
        for (const entry of matches.slice(start, start + lookupPageSize)) {
            const row = document.createElement('tr');
            for (const name of fieldNames) {
                const cell = document.createElement(name === 'english' ? 'th' : 'td');
                if (name === 'english') cell.scope = 'row';
                if (fields[name].lang) cell.lang = fields[name].lang;
                cell.dataset.label = fields[name].label;
                cell.textContent = entry[name];
                row.append(cell);
            }
            rows.append(row);
        }
        byId('results-body').replaceChildren(rows);
        byId('results').hidden = !matches.length;
        byId('results').scrollTop = 0;
        byId('lookup-pages').hidden = pageCount < 2;
        byId('lookup-page').textContent = 'Trang ' + (lookupPage + 1) + ' / ' + pageCount;
        byId('lookup-prev').disabled = lookupPage === 0;
        byId('lookup-next').disabled = lookupPage + 1 >= pageCount;
    }

    function shuffled(items) {
        const result = [...items];
        for (let index = result.length - 1; index > 0; index--) {
            const swap = Math.floor(Math.random() * (index + 1));
            [result[index], result[swap]] = [result[swap], result[index]];
        }
        return result;
    }

    function resetWordPractice() {
        const setSelect = byId('word-set');
        const total = wordEntries.length;
        const setCount = Math.ceil(total / wordSetSize);
        setSelect.replaceChildren(...Array.from({ length: setCount }, (_, index) => {
            const size = Math.min(wordSetSize, total - index * wordSetSize);
            return new Option('Bộ ' + (index + 1) + ' · ' + size + ' từ', String(index));
        }));
        setSelect.disabled = !setCount;
        startWordSet(0);
    }

    function startWordSet(setIndex, focusInput = false) {
        const start = setIndex * wordSetSize;
        const words = shuffled(wordEntries.slice(start, start + wordSetSize));
        wordPractice = { setIndex, words, answered: 0 };
        byId('word-set').value = String(setIndex);
        setFeedback(byId('word-status'), words.length ? '' : 'Chưa có từ vựng để luyện.');
        renderWordPractice(focusInput);
    }

    function renderWordPractice(focusInput = false) {
        const { setIndex, words, answered } = wordPractice;
        const word = words[answered];
        const completed = words.length > 0 && !word;
        const progress = byId('word-progress-bar');
        byId('word-results').hidden = !word;
        progress.hidden = !words.length;
        progress.max = words.length || 1;
        progress.value = answered;
        byId('word-progress').textContent = words.length
            ? 'Bộ ' + (setIndex + 1) + ' · ' + answered + ' / ' + words.length + ' từ đã đúng'
            : 'Học từ vựng';
        byId('word-submit').hidden = !word;
        byId('word-toggle').hidden = !word;
        byId('word-restart').hidden = !completed;
        byId('word-next-set').hidden = !completed || (setIndex + 1) * wordSetSize >= wordEntries.length;

        for (const value of wordValues) {
            value.textContent = word?.[value.dataset.studyWordField] ?? '';
        }
        for (const input of Object.values(wordInputs)) {
            input.value = '';
            input.removeAttribute('aria-invalid');
        }
        if (focusInput && word) wordInputs.english.focus();
    }

    function selectMode(nextMode) {
        mode = nextMode;
        const quizActive = mode === 'quiz';
        for (const button of modeButtons) {
            const active = button.dataset.studyMode === mode;
            button.classList.toggle('active', active);
            const state = button.dataset.studyMode === 'lookup' ? 'aria-pressed' : 'aria-expanded';
            button.setAttribute(state, String(active));
        }
        for (const list of groupLists) {
            const listMode = list.dataset.studyGroups;
            list.hidden = listMode !== mode || !list.childElementCount;
            for (const button of list.querySelectorAll('[data-study-group]')) {
                const active = button.dataset.studyGroup === selectedGroups[listMode];
                button.classList.toggle('active', active);
                button.setAttribute('aria-pressed', String(active));
            }
        }
        byId('quiz-config').hidden = !quizActive;
        byId('word-mode').hidden = mode !== 'words';
        byId('lookup').hidden = mode !== 'lookup';
        byId('question').hidden = !quizActive || !quiz || quiz.index === quiz.questions.length;
        byId('summary').hidden = !quizActive || !quiz || quiz.index !== quiz.questions.length;
    }

    function getSettings() {
        const roles = Object.fromEntries(roleInputs.map(input => [input.dataset.studyField, input.value]));
        const prompts = fieldNames.filter(name => roles[name] === 'question');
        const hints = fieldNames.filter(name => roles[name] === 'show');
        const answers = fieldNames.filter(name => roles[name] === 'answer');
        const visible = [...prompts, ...hints];
        const multipleChoice = roles.english === 'question';
        const gradeEnglishOnly = roles.english === 'answer' && roles.meaning === 'answer' &&
            clueFields.every(name => visible.includes(name));
        let error = '';
        if (multipleChoice && roles.meaning !== 'answer') {
            error = 'Chọn Trả lời cho cột E để hiện bốn đáp án tiếng Việt.';
        } else if (roles.meaning === 'question' && roles.english !== 'answer') {
            error = 'Chọn Trả lời cho cột D để nhập từ tiếng Anh.';
        } else if (!visible.length) {
            error = 'Chọn ít nhất một cột làm Câu hỏi hoặc đặt ở trạng thái Hiện.';
        }
        const graded = gradeEnglishOnly ? ['english'] : answers;
        return { prompts, hints, answers, visible, graded, multipleChoice, gradeEnglishOnly, error };
    }

    function getQuestionPool(settings) {
        if (settings.error) return [];
        const pool = new Map();
        for (const entry of quizEntries) {
            if (settings.prompts.some(name => !entry[name]) ||
                settings.graded.some(name => !entry[name]) ||
                !settings.visible.some(name => entry[name])) continue;
            const clue = JSON.stringify(settings.visible.map(name => key(entry[name])));
            if (!pool.has(clue)) pool.set(clue, []);
            pool.get(clue).push(entry);
        }
        return [...pool.values()];
    }

    function meaningChoices(correct, alternatives, pools) {
        const excluded = new Set(alternatives.flatMap(entry => meaningKeys(entry.meaning)));
        const options = [correct];
        for (const pool of pools) {
            const start = Math.floor(Math.random() * pool.length);
            for (let offset = 0; offset < pool.length; offset++) {
                const meaning = pool[(start + offset) % pool.length];
                const keys = meaningKeys(meaning);
                if (!keys.length || keys.some(value => excluded.has(value))) continue;
                options.push(meaning);
                if (options.length === 4) return shuffled(options);
                keys.forEach(value => excluded.add(value));
            }
        }
        return options;
    }

    function prepareQuestions(settings, size) {
        const questions = [];
        const pools = [];
        const byEnglish = new Map();
        if (settings.multipleChoice) {
            pools.push(shuffled(quizEntries.map(entry => entry.meaning)),
                shuffled(vocabulary.entries.map(entry => entry.meaning)), extraMeanings);
            for (const entry of vocabulary.entries) {
                const english = key(entry.english);
                if (!byEnglish.has(english)) byEnglish.set(english, []);
                byEnglish.get(english).push(entry);
            }
        }
        for (const matches of shuffled(getQuestionPool(settings))) {
            const entry = matches[Math.floor(Math.random() * matches.length)];
            const options = settings.multipleChoice
                ? meaningChoices(entry.meaning, byEnglish.get(key(entry.english)), pools)
                : [];
            if (settings.multipleChoice && options.length !== 4) continue;
            questions.push({ entry, matches, options });
            if (questions.length >= size) break;
        }
        return questions;
    }

    function renderQuizNote() {
        const settings = getSettings();
        const count = getQuestionPool(settings).length;
        const size = Number(byId('size').value) || count;
        const group = groupLabel(selectedGroups.quiz);
        const groupNote = group ? ' trong bộ ' + group : '';
        byId('start').disabled = count === 0;
        byId('quiz-note').textContent = settings.error || (count
            ? Math.min(count, size) + ' câu' + groupNote + '.' +
                (settings.gradeEnglishOnly ? ' Chỉ chấm cột D.' : '')
            : 'Bộ này chưa có từ vựng phù hợp với cấu hình.');
    }

    function updateSettings() {
        quiz = null;
        byId('quiz-config').open = true;
        byId('question').hidden = true;
        byId('summary').hidden = true;
        byId('start').textContent = 'Bắt đầu';
        renderQuizNote();
    }

    function setPreset(name) {
        for (const input of roleInputs) {
            input.value = presets[name][input.dataset.studyField] || 'hide';
        }
        byId('preset').value = name;
        updateSettings();
    }

    function renderFields(id, names, entry) {
        const list = byId(id);
        list.replaceChildren();
        for (const name of names) {
            const item = document.createElement('div');
            const term = document.createElement('dt');
            const value = document.createElement('dd');
            term.textContent = fields[name].label;
            value.textContent = entry[name];
            if (fields[name].lang) value.lang = fields[name].lang;
            item.append(term, value);
            list.append(item);
        }
        list.hidden = !names.length;
    }

    function addAnswerInput(name) {
        const label = document.createElement('label');
        label.className = 'form-label';
        label.htmlFor = 'study-answer-' + name;
        label.textContent = fields[name].label;
        const input = document.createElement('input');
        input.type = 'text';
        input.id = label.htmlFor;
        input.name = name;
        input.className = 'form-control';
        input.autocomplete = 'off';
        input.autocapitalize = 'off';
        input.spellcheck = false;
        input.required = true;
        if (fields[name].lang) input.lang = fields[name].lang;
        const item = document.createElement('div');
        item.append(label, input);
        return item;
    }

    function renderChoices(options, onlyAnswer) {
        const choices = byId('choices');
        choices.replaceChildren();
        for (const [index, meaning] of options.entries()) {
            if (onlyAnswer) {
                const button = document.createElement('button');
                button.className = 'btn btn-outline-primary';
                button.type = 'button';
                button.textContent = meaning;
                button.addEventListener('click', () => checkAnswer({ meaning: key(meaning) }));
                choices.append(button);
                continue;
            }
            const input = document.createElement('input');
            input.className = 'btn-check';
            input.type = 'radio';
            input.name = 'meaning';
            input.id = 'study-choice-' + index;
            input.value = meaning;
            input.required = true;
            const label = document.createElement('label');
            label.className = 'btn btn-outline-primary';
            label.htmlFor = input.id;
            label.textContent = meaning;
            choices.append(input, label);
        }
    }

    function setNextButton() {
        const next = byId('next-question');
        next.textContent = quiz.index + 1 === quiz.questions.length ? 'Xem kết quả' : 'Câu tiếp theo';
        next.hidden = false;
    }

    function renderQuestion(previousCorrect = false) {
        const { settings, index, questions } = quiz;
        const { entry, options } = questions[index];
        const onlyChoice = settings.multipleChoice && settings.answers.length === 1;
        quiz.missed = false;
        byId('progress-label').textContent = 'Câu ' + (index + 1) + ' / ' + questions.length;
        byId('progress').max = questions.length;
        byId('progress').value = index + 1;
        renderFields('prompts', settings.prompts, entry);
        renderFields('visible-fields', settings.hints, entry);
        renderFields('revealed-fields', [], entry);

        byId('answer-fields').replaceChildren(...settings.answers
            .filter(name => !(settings.multipleChoice && name === 'meaning')).map(addAnswerInput));
        renderChoices(options, onlyChoice);
        byId('meaning-options').hidden = !settings.multipleChoice;
        byId('answer-form').hidden = !settings.answers.length;
        byId('submit-answer').hidden = onlyChoice || !settings.answers.length;
        byId('reveal').hidden = !settings.answers.length;
        byId('reveal').textContent = selectedGroups.quiz === rapidGroup ? 'Bỏ qua câu này' : 'Xem đáp án';
        byId('next-question').hidden = true;
        if (!settings.answers.length) setNextButton();
        setFeedback(byId('answer-status'), previousCorrect ? 'Câu trước chính xác.' : '', 'success');
        byId('progress-label').focus();
    }

    function nextQuestion(previousCorrect = false) {
        quiz.index++;
        if (quiz.index < quiz.questions.length) {
            renderQuestion(previousCorrect);
            return;
        }
        byId('question').hidden = true;
        byId('summary').hidden = false;
        byId('summary-score').textContent = quiz.settings.answers.length
            ? 'Đúng ngay lần đầu ' + quiz.correct + ' / ' + quiz.questions.length + ' câu.'
            : 'Đã xem ' + quiz.questions.length + ' mục từ vựng.';
        byId('summary-title').focus();
    }

    function selectGroup(studyMode, group) {
        selectedGroups[studyMode] = group;
        const entries = vocabulary.entries.filter(entry => entry.group == null || entry.group === group);
        if (studyMode === 'quiz') {
            quizEntries = entries;
            setPreset(group === rapidGroup ? 'clues' : 'vi');
        } else {
            wordEntries = entries;
            resetWordPractice();
        }
    }

    function renderGroupTabs(groups) {
        for (const list of groupLists) {
            const tabs = document.createDocumentFragment();
            for (const group of groups) {
                const button = document.createElement('button');
                button.className = 'study-tab';
                button.type = 'button';
                button.dataset.studyGroup = group;
                button.textContent = groupLabel(group);
                tabs.append(button);
            }
            list.replaceChildren(tabs);
        }
    }

    function resetVocabulary() {
        byId('file-summary').textContent = vocabulary.entries.length
            ? vocabulary.fileName + ' · ' + vocabulary.entries.length + ' từ'
            : 'Chưa có từ vựng. Hãy nhập file Excel để bắt đầu.';
        byId('source').hidden = !importedVocabulary;
        byId('source').textContent = usingImport ? 'Dùng bộ mặc định' : 'Dùng file đã nhập';
        englishSearch.value = '';
        meaningSearch.value = '';
        lookupPage = 0;
        const groups = [...new Set(vocabulary.entries.map(entry => entry.group).filter(Boolean))];
        for (const [studyMode, group] of Object.entries(selectedGroups)) {
            selectGroup(studyMode, groups.includes(group) ? group : groups[0] ?? null);
        }
        renderGroupTabs(groups);
        selectMode(mode);
        renderLookup();
    }

    for (const button of modeButtons) {
        button.addEventListener('click', () => {
            const nextMode = button.dataset.studyMode;
            selectMode(mode === nextMode && nextMode !== 'lookup' ? null : nextMode);
        });
    }
    for (const list of groupLists) {
        const studyMode = list.dataset.studyGroups;
        list.addEventListener('click', event => {
            const button = event.target.closest('[data-study-group]');
            if (!button || button.dataset.studyGroup === selectedGroups[studyMode]) return;
            selectGroup(studyMode, button.dataset.studyGroup);
            selectMode(studyMode);
        });
    }

    byId('word-set').addEventListener('change', event => startWordSet(Number(event.target.value), true));
    byId('word-next-set').addEventListener('click', () => startWordSet(wordPractice.setIndex + 1, true));
    byId('word-restart').addEventListener('click', () => startWordSet(wordPractice.setIndex, true));
    byId('word-toggle').addEventListener('click', event => {
        const example = byId('word-example');
        example.hidden = !example.hidden;
        event.currentTarget.textContent = example.hidden ? 'Hiện dòng mẫu' : 'Ẩn dòng mẫu';
        event.currentTarget.setAttribute('aria-expanded', String(!example.hidden));
    });
    byId('word-form').addEventListener('submit', event => {
        event.preventDefault();
        const { words, answered } = wordPractice;
        const word = words[answered];
        if (mode !== 'words' || !word) return;
        const { english, meaning } = wordInputs;
        const status = byId('word-status');
        const englishAnswer = key(english.value);
        const meaningAnswer = key(meaning.value);
        const englishCorrect = englishAnswer === key(word.english);
        const meaningCorrect = meaningKeys(word.meaning).includes(meaningAnswer);
        english.setAttribute('aria-invalid', String(!englishCorrect));
        meaning.setAttribute('aria-invalid', String(!meaningCorrect));

        const errors = [];
        if (!englishCorrect) errors.push(englishAnswer ? 'Tiếng Anh chưa đúng.' : 'Hãy nhập từ tiếng Anh.');
        if (!meaningCorrect) errors.push(meaningAnswer ? 'Nghĩa tiếng Việt chưa đúng.' : 'Hãy nhập nghĩa tiếng Việt.');
        if (errors.length) {
            setFeedback(status, errors.join(' '), 'error');
            const input = englishCorrect ? meaning : english;
            input.focus();
            input.select();
            return;
        }
        wordPractice.answered++;
        const completed = wordPractice.answered === words.length;
        setFeedback(status, completed ? 'Đã hoàn thành bộ từ vựng.' : 'Chính xác. Hãy nhập từ tiếp theo.', 'success');
        renderWordPractice(!completed);
        if (completed) (byId('word-next-set').hidden ? byId('word-restart') : byId('word-next-set')).focus();
    });
    for (const input of roleInputs) {
        input.addEventListener('change', () => {
            const name = input.dataset.studyField;
            if (input.value === 'question' && (name === 'english' || name === 'meaning')) {
                byId(name === 'english' ? 'role-meaning' : 'role-english').value = 'answer';
            }
            byId('preset').value = 'custom';
            updateSettings();
        });
    }
    for (const search of [englishSearch, meaningSearch]) {
        search.addEventListener('input', () => {
            lookupPage = 0;
            renderLookup();
        });
    }
    byId('lookup-prev').addEventListener('click', () => {
        lookupPage--;
        renderLookup();
    });
    byId('lookup-next').addEventListener('click', () => {
        lookupPage++;
        renderLookup();
    });
    const updateImportPanel = () => { byId('import-panel').open = !compactLayout.matches; };
    compactLayout.addEventListener('change', updateImportPanel);
    updateImportPanel();
    byId('source').addEventListener('click', () => {
        setFeedback(byId('import-status'));
        setSource(!usingImport);
    });
    byId('preset').addEventListener('change', event => setPreset(event.target.value));
    byId('size').addEventListener('change', updateSettings);
    byId('file').addEventListener('change', updateFileName);

    function updateFileName() {
        const file = byId('file');
        const name = file.files[0]?.name || '';
        byId('file-name').textContent = name;
        byId('file-name').hidden = !name;
        file.title = name;
    }

    byId('import-form').addEventListener('submit', async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const fileInput = byId('file');
        const submit = form.querySelector('button');
        const status = byId('import-status');
        const body = new FormData(form);
        if (fileInput.files[0]?.size > 5 * 1024 * 1024) {
            setFeedback(status, 'File Excel vượt quá dung lượng 5 MB.', 'error');
            return;
        }
        submit.disabled = true;
        fileInput.disabled = true;
        setFeedback(status, 'Đang đọc file Excel…');
        try {
            const response = await fetch(form.action, { method: 'POST', body });
            const data = await response.json().catch(() => null);
            if (!response.ok || !data?.entries?.length) {
                throw new Error(data?.message || 'Không nhập được file Excel. Hãy thử lại.');
            }
            importedVocabulary = data;
            const saved = setSource(true);
            form.reset();
            updateFileName();
            const message = 'Đã nhập ' + data.entries.length + ' từ.';
            setFeedback(status, saved ? message : message + ' Danh sách chỉ có trong lần mở trang này.', 'success');
        } catch (error) {
            setFeedback(status, error instanceof TypeError ? 'Không kết nối được để nhập Excel. Hãy thử lại.' : error.message, 'error');
        } finally {
            submit.disabled = false;
            fileInput.disabled = false;
        }
    });

    byId('quiz-settings').addEventListener('submit', event => {
        event.preventDefault();
        const settings = getSettings();
        const questions = prepareQuestions(settings, Number(byId('size').value) || Infinity);
        if (!questions.length) {
            byId('quiz-note').textContent = settings.error || 'Bộ này chưa đủ dữ liệu để tạo câu hỏi.';
            return;
        }
        quiz = { settings, questions, index: 0, correct: 0, missed: false };
        byId('quiz-config').open = false;
        byId('start').textContent = 'Bắt đầu lại';
        byId('question').hidden = false;
        byId('summary').hidden = true;
        renderQuestion();
    });

    function checkAnswer(values) {
        const { settings } = quiz;
        const { entry, matches } = quiz.questions[quiz.index];
        if (settings.answers.some(name => !values[name])) {
            setFeedback(byId('answer-status'), 'Hãy điền đủ các ô trả lời.', 'error');
            return;
        }
        const candidates = settings.multipleChoice ? [entry] : matches;
        const correct = candidates.some(candidate => settings.graded.every(name => {
            if (name === 'meaning' && !settings.multipleChoice) {
                return meaningKeys(candidate.meaning).includes(values.meaning);
            }
            return key(candidate[name]) === values[name];
        }));
        if (!correct) {
            quiz.missed = true;
            setFeedback(byId('answer-status'), 'Chưa đúng. Hãy thử lại.', 'error');
            return;
        }
        if (!quiz.missed) quiz.correct++;
        nextQuestion(true);
    }

    byId('answer-form').addEventListener('submit', event => {
        event.preventDefault();
        if (!quiz || event.currentTarget.hidden) return;
        const answers = new FormData(event.currentTarget);
        const values = Object.fromEntries(quiz.settings.answers.map(name => [name, key(answers.get(name) || '')]));
        checkAnswer(values);
    });

    byId('reveal').addEventListener('click', () => {
        if (selectedGroups.quiz === rapidGroup) {
            nextQuestion();
            return;
        }
        byId('answer-form').hidden = true;
        byId('submit-answer').hidden = true;
        byId('reveal').hidden = true;
        setFeedback(byId('answer-status'));
        renderFields('revealed-fields', quiz.settings.answers, quiz.questions[quiz.index].entry);
        setNextButton();
        byId('next-question').focus();
    });
    byId('next-question').addEventListener('click', () => nextQuestion());

    resetVocabulary();
})();
