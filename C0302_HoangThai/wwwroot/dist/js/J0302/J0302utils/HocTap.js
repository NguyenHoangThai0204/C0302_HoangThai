(() => {
    'use strict';

    const byId = id => document.getElementById('study-' + id);
    const storageKey = 'c0302.hoctap.vocabulary.v1';
    const sourceKey = 'c0302.hoctap.source';
    const initialData = JSON.parse(byId('initial-data').textContent);
    const groupButtons = [...document.querySelectorAll('[data-study-group]')];
    const roleInputs = [...document.querySelectorAll('[data-study-field]')];
    const fields = {
        english: { label: 'Tiếng Anh', lang: 'en' },
        meaning: { label: 'Nghĩa tiếng Việt', lang: 'vi' },
        phonetics: { label: 'Phiên âm IPA' },
        vietnameseReading: { label: 'Cách đọc kiểu Việt', lang: 'vi' },
        partOfSpeech: { label: 'Từ loại' }
    };
    const fieldNames = Object.keys(fields);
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

    function readSavedData() {
        try {
            const saved = JSON.parse(localStorage.getItem(storageKey));
            if (typeof saved?.fileName === 'string' && Array.isArray(saved.entries) &&
                saved.entries.length && saved.entries.every(entry =>
                    entry && fieldNames.every(name => typeof entry[name] === 'string') &&
                    entry.english && entry.meaning &&
                    (entry.group == null || groupButtons.some(button => button.dataset.studyGroup === entry.group)))) {
                return { saved, active: localStorage.getItem(sourceKey) === 'import' };
            }
        } catch {
            // Có thể dùng bộ mặc định khi bộ nhớ trình duyệt không khả dụng.
        }
        return { saved: null, active: false };
    }

    let { saved: importedVocabulary, active: usingImport } = readSavedData();
    let vocabulary = usingImport ? importedVocabulary : initialData;
    let selectedGroup = groupButtons[0].dataset.studyGroup;
    let entries = [];
    let quiz = null;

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

    function renderLookup() {
        const query = key(byId('search').value);
        const matches = vocabulary.entries.map(entry => ({ entry, word: key(entry.english) }))
            .filter(({ word }) => word.includes(query));
        if (query) {
            const rank = word => word === query ? 0 : Number(!word.startsWith(query)) + 1;
            matches.sort((first, second) => rank(first.word) - rank(second.word));
        }
        byId('result-count').textContent = matches.length
            ? (query ? 'Tìm thấy ' + matches.length + ' kết quả' : matches.length + ' mục từ vựng')
            : 'Không tìm thấy từ tiếng Anh phù hợp.';
        const rows = document.createDocumentFragment();
        for (const { entry } of matches) {
            const row = document.createElement('tr');
            for (const name of fieldNames) {
                const cell = document.createElement(name === 'english' ? 'th' : 'td');
                if (name === 'english') cell.scope = 'row';
                if (fields[name].lang) cell.lang = fields[name].lang;
                cell.textContent = entry[name];
                row.append(cell);
            }
            rows.append(row);
        }
        byId('results-body').replaceChildren(rows);
        byId('results').hidden = !matches.length;
        byId('results').scrollTop = 0;
    }

    function shuffled(items) {
        const result = [...items];
        for (let index = result.length - 1; index > 0; index--) {
            const swap = Math.floor(Math.random() * (index + 1));
            [result[index], result[swap]] = [result[swap], result[index]];
        }
        return result;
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
        for (const entry of entries) {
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
            pools.push(shuffled(entries.map(entry => entry.meaning)),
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
        byId('start').disabled = count === 0;
        byId('quiz-note').textContent = settings.error || (count
            ? Math.min(count, size) + ' câu trong bộ ' + selectedGroup + '.' + (settings.gradeEnglishOnly ? ' Chỉ chấm cột D.' : '')
            : 'Bộ này chưa có từ vựng phù hợp với cấu hình.');
    }

    function updateSettings() {
        quiz = null;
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
        byId('reveal').textContent = selectedGroup === 'Học' ? 'Xem đáp án' : 'Bỏ qua câu này';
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

    function selectGroup(group) {
        selectedGroup = group;
        entries = vocabulary.entries.filter(entry => entry.group == null || entry.group === group);
        for (const button of groupButtons) {
            const active = button.dataset.studyGroup === group;
            button.classList.toggle('active', active);
            button.setAttribute('aria-pressed', String(active));
        }
        setPreset(group === 'Học' ? 'vi' : 'clues');
    }

    function resetVocabulary() {
        byId('file-summary').textContent = vocabulary.entries.length
            ? vocabulary.fileName + ' · ' + vocabulary.entries.length + ' mục từ vựng'
            : 'Chưa có từ vựng. Hãy nhập file Excel để bắt đầu.';
        byId('source').hidden = !importedVocabulary;
        byId('source').textContent = usingImport ? 'Dùng bộ mặc định' : 'Dùng file đã nhập';
        byId('search').value = '';
        const available = vocabulary.entries.some(entry => entry.group == null || entry.group === selectedGroup);
        selectGroup(available ? selectedGroup : vocabulary.entries[0]?.group || groupButtons[0].dataset.studyGroup);
        renderLookup();
    }

    for (const button of groupButtons) {
        button.addEventListener('click', () => {
            const group = button.dataset.studyGroup;
            if (group !== selectedGroup) selectGroup(group);
        });
    }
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
    byId('search').addEventListener('input', renderLookup);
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
        byId('file-name').textContent = name || 'Chưa chọn file';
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
            const message = 'Đã nhập ' + data.entries.length + ' mục từ vựng.';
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
        byId('start').textContent = 'Bắt đầu lại';
        byId('question').hidden = false;
        byId('summary').hidden = true;
        renderQuestion();
        byId('question').scrollIntoView({ block: 'nearest' });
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
        if (selectedGroup !== 'Học') {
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
