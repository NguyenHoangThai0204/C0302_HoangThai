(() => {
    'use strict';

    const byId = id => document.getElementById('study-' + id);
    const storageKey = 'c0302.hoctap.vocabulary.v1';
    const initialData = JSON.parse(byId('initial-data').textContent);
    const fields = [
        ['english', 'Tiếng Anh', 'en'],
        ['phonetics', 'Phiên âm'],
        ['vietnameseReading', 'Cách đọc kiểu Việt'],
        ['partOfSpeech', 'Từ loại'],
        ['meaning', 'Nghĩa tiếng Việt']
    ];
    const partOfSpeechNames = new Map([
        ['Danh từ', ['noun', 'n']],
        ['Động từ', ['verb', 'v']],
        ['Tính từ', ['adjective', 'adj', 'a']],
        ['Trạng từ', ['adverb', 'adv', 'phó từ']],
        ['Đại từ', ['pronoun', 'pron']],
        ['Giới từ', ['preposition', 'prep']],
        ['Liên từ', ['conjunction', 'conj']],
        ['Thán từ', ['interjection', 'interj', 'int', 'cảm thán từ']],
        ['Mạo từ', ['article', 'art']],
        ['Từ hạn định', ['determiner', 'det']],
        ['Số từ', ['numeral', 'num']],
        ['Trợ động từ', ['auxiliary verb', 'aux']],
        ['Động từ khuyết thiếu', ['modal verb', 'modal']],
        ['Cụm động từ', ['phrasal verb']],
        ['Cụm từ', ['phrase']],
        ['Thành ngữ', ['idiom']]
    ]);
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

    const partOfSpeechAliases = new Map(
        Array.from(partOfSpeechNames).flatMap(([label, aliases]) => [label, ...aliases]
            .map(alias => [key(alias), label]))
    );
    const meaningKeys = value => [key(value), ...value.split(/[,;/\n]+/).map(key)].filter(Boolean);

    function readSavedData() {
        try {
            const saved = JSON.parse(localStorage.getItem(storageKey));
            if (typeof saved?.fileName === 'string' && saved.entries?.length &&
                Array.isArray(saved.entries) && saved.entries.every(entry =>
                    entry && fields.every(([name]) => typeof entry[name] === 'string') &&
                    entry.english && entry.meaning)) {
                return saved;
            }
        } catch {
            // Từ vựng mẫu vẫn dùng được khi trình duyệt chặn hoặc xóa bộ nhớ.
        }
        return initialData;
    }

    let vocabulary = readSavedData();
    let quiz = null;

    function setFeedback(element, message = '', kind = '') {
        element.textContent = message;
        element.dataset.kind = kind;
        element.hidden = !message;
    }

    function renderLookup() {
        const query = key(byId('search').value);
        const matches = query
            ? vocabulary.entries.map(entry => ({ entry, word: key(entry.english) }))
                .filter(({ word }) => word.includes(query))
                .sort((first, second) => {
                    const rank = word => word === query ? 0 : word.startsWith(query) ? 1 : 2;
                    return rank(first.word) - rank(second.word);
                }).map(({ entry }) => entry)
            : vocabulary.entries;
        byId('result-count').textContent = matches.length
            ? (query ? `Tìm thấy ${matches.length} kết quả` : `${matches.length} mục từ vựng`)
            : 'Không tìm thấy từ tiếng Anh phù hợp.';
        const rows = document.createDocumentFragment();
        for (const entry of matches) {
            const row = document.createElement('tr');
            for (const [name, , lang] of fields) {
                const cell = document.createElement(name === 'english' ? 'th' : 'td');
                if (name === 'english') cell.scope = 'row';
                if (lang) cell.lang = lang;
                cell.textContent = entry[name] || '—';
                row.append(cell);
            }
            rows.append(row);
        }
        byId('results-body').replaceChildren(rows);
        const results = byId('results');
        results.hidden = !matches.length;
        results.scrollTop = 0;
    }

    function shuffled(items) {
        const result = [...items];
        for (let index = result.length - 1; index > 0; index--) {
            const swap = Math.floor(Math.random() * (index + 1));
            [result[index], result[swap]] = [result[swap], result[index]];
        }
        return result;
    }

    function meaningChoices(correct, entries, candidates) {
        const correctKeys = new Set(entries.flatMap(entry => meaningKeys(entry.meaning)));
        const used = new Set();
        const options = [correct];
        for (const candidate of candidates) {
            const candidateKey = key(candidate);
            if (used.has(candidateKey) || meaningKeys(candidate).some(value => correctKeys.has(value))) continue;
            options.push(candidate);
            used.add(candidateKey);
            if (options.length === 4) break;
        }
        return options;
    }

    function getQuestionPool(mode) {
        const field = mode === 'vi' ? 'meaning' : 'english';
        const groups = new Map();
        for (const entry of vocabulary.entries) {
            const prompt = key(entry[field]);
            if (!groups.has(prompt)) groups.set(prompt, []);
            groups.get(prompt).push(entry);
        }
        return [...groups.values()].filter(entries => mode === 'vi' ||
            meaningChoices(entries[0].meaning, entries, extraMeanings).length === 4 ||
            meaningChoices(entries[0].meaning, entries, [
                ...extraMeanings, ...vocabulary.entries.map(entry => entry.meaning)
            ]).length === 4);
    }

    function renderQuizNote() {
        const count = getQuestionPool(byId('mode').value).length;
        const size = Number(byId('size').value);
        byId('start').disabled = count === 0;
        byId('quiz-note').textContent = count === 0
            ? 'Danh sách hiện tại chưa đủ dữ liệu cho hướng luyện này.'
            : count < size
                ? `Có ${count} câu khác nhau. Các câu sẽ được xáo trộn và lặp theo lượt để đủ ${size} câu.`
                : `${count} câu có thể luyện từ danh sách hiện tại.`;
    }

    function renderQuestion() {
        const entries = quiz.questions[quiz.index];
        quiz.entry = entries[Math.floor(Math.random() * entries.length)];
        quiz.answerMissed = false;
        quiz.typeMissed = false;
        quiz.acceptedTypes = [];
        const isVietnamese = quiz.mode === 'vi';
        const prompt = byId('prompt');
        prompt.textContent = quiz.entry[isVietnamese ? 'meaning' : 'english'];
        prompt.lang = quiz.mode;
        byId('progress-label').textContent = `Câu ${quiz.index + 1} / ${quiz.questions.length}`;
        byId('progress').max = quiz.questions.length;
        byId('progress').value = quiz.index + 1;
        byId('answer').value = '';
        byId('answer-form').hidden = !isVietnamese;
        byId('meaning-options').hidden = isVietnamese;
        byId('word-details').hidden = true;
        byId('type-form').hidden = true;
        byId('next-question').hidden = true;
        byId('reveal').hidden = false;
        byId('reveal-type').hidden = false;
        byId('part-of-speech').disabled = false;
        byId('type-form').querySelector('button[type="submit"]').disabled = false;
        setFeedback(byId('answer-status'));
        setFeedback(byId('type-status'));

        const choices = byId('meaning-options');
        choices.replaceChildren();
        if (!isVietnamese) {
            const workbookMeanings = vocabulary.entries.map(entry => entry.meaning);
            const candidates = [...shuffled(extraMeanings), ...shuffled(workbookMeanings)];
            const options = meaningChoices(quiz.entry.meaning, entries, candidates);
            for (const meaning of shuffled(options)) {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'btn btn-outline-primary';
                button.textContent = meaning;
                button.addEventListener('click', () => {
                    if (meaning === quiz.entry.meaning) {
                        finishTranslation([quiz.entry], false);
                    } else {
                        quiz.answerMissed = true;
                        setFeedback(byId('answer-status'), 'Chưa đúng. Hãy chọn lại.', 'error');
                    }
                });
                choices.append(button);
            }
        }
        prompt.focus();
    }

    function renderDetails(showType) {
        const details = byId('word-details');
        details.replaceChildren();
        for (const [name, label, lang] of fields) {
            if (name === 'partOfSpeech' && !showType) continue;
            const item = document.createElement('div');
            const term = document.createElement('dt');
            const value = document.createElement('dd');
            term.textContent = label;
            value.textContent = quiz.entry[name] || '—';
            if (lang) value.lang = lang;
            item.append(term, value);
            details.append(item);
        }
        details.hidden = false;
    }

    function entryTypes(entry) {
        return entry.partOfSpeech.split(/[,;/|\n]+/)
            .map(type => type.trim().replace(/\.+$/, '')).filter(Boolean)
            .map(type => partOfSpeechAliases.get(key(type)) || type);
    }

    function renderPartOfSpeech() {
        const options = new Map(quiz.acceptedTypes.map(label => [key(label), label]));
        const otherTypes = [...new Set(vocabulary.entries.flatMap(entryTypes))];
        for (const label of [...shuffled(otherTypes), ...shuffled(partOfSpeechNames.keys())]) {
            if (options.size >= 4) break;
            if (!options.has(key(label))) options.set(key(label), label);
        }
        const select = byId('part-of-speech');
        select.replaceChildren(new Option('Chọn từ loại', ''),
            ...shuffled(options.values()).map(label => new Option(label, key(label))));
        byId('type-form').hidden = false;
        select.focus();
    }

    function enableNext() {
        const next = byId('next-question');
        next.textContent = quiz.index + 1 === quiz.questions.length ? 'Xem kết quả' : 'Câu tiếp theo';
        next.hidden = false;
        next.focus();
    }

    function finishTranslation(matches, revealed) {
        quiz.entry = matches[0];
        if (!revealed && !quiz.answerMissed) quiz.correct++;
        byId('answer-form').hidden = true;
        byId('reveal').hidden = true;
        for (const button of byId('meaning-options').children) {
            button.disabled = true;
            if (button.textContent === quiz.entry.meaning) {
                button.classList.replace('btn-outline-primary', 'btn-success');
            }
        }
        setFeedback(byId('answer-status'), revealed ? 'Đáp án ở bên dưới.' : 'Chính xác!', revealed ? '' : 'success');
        quiz.acceptedTypes = quiz.mode === 'vi' ? [...new Set(matches.flatMap(entryTypes))] : [];
        renderDetails(!quiz.acceptedTypes.length);
        if (quiz.acceptedTypes.length) {
            quiz.typeQuestions++;
            renderPartOfSpeech();
        } else {
            enableNext();
        }
    }

    function finishType(revealed) {
        if (!revealed && !quiz.typeMissed) quiz.typeCorrect++;
        const types = quiz.acceptedTypes.join(' / ');
        setFeedback(byId('type-status'), revealed ? `Từ loại là ${types}.` : `Chính xác! Từ loại là ${types}.`,
            revealed ? '' : 'success');
        byId('reveal-type').hidden = true;
        byId('part-of-speech').disabled = true;
        byId('type-form').querySelector('button[type="submit"]').disabled = true;
        renderDetails(true);
        enableNext();
    }

    function resetVocabulary() {
        byId('file-summary').textContent = vocabulary.entries.length
            ? `${vocabulary.fileName} · ${vocabulary.entries.length} mục từ vựng`
            : 'Chưa có từ vựng. Hãy nhập file Excel để bắt đầu.';
        renderLookup();
        quiz = null;
        byId('question').hidden = true;
        byId('summary').hidden = true;
        byId('start').textContent = 'Bắt đầu';
        renderQuizNote();
    }

    byId('search').addEventListener('input', renderLookup);
    byId('mode').addEventListener('change', renderQuizNote);
    byId('size').addEventListener('change', renderQuizNote);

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
            vocabulary = data;
            let saved = true;
            try {
                localStorage.setItem(storageKey, JSON.stringify(data));
            } catch {
                saved = false;
            }
            byId('search').value = '';
            resetVocabulary();
            form.reset();
            setFeedback(status, saved ? `Đã nhập ${data.entries.length} mục từ vựng.`
                : `Đã nhập ${data.entries.length} mục từ. Trình duyệt không lưu được danh sách sau khi tải lại trang.`,
            saved ? 'success' : '');
        } catch (error) {
            setFeedback(status, error instanceof TypeError ? 'Không kết nối được để nhập Excel. Hãy thử lại.' : error.message, 'error');
        } finally {
            submit.disabled = false;
            fileInput.disabled = false;
        }
    });

    byId('quiz-settings').addEventListener('submit', event => {
        event.preventDefault();
        const mode = byId('mode').value;
        const size = Number(byId('size').value);
        const pool = getQuestionPool(mode);
        if (!pool.length) return;
        const questions = [];
        while (questions.length < size) {
            const round = shuffled(pool);
            if (round.length > 1 && round[0] === questions.at(-1)) {
                [round[0], round[1]] = [round[1], round[0]];
            }
            questions.push(...round.slice(0, size - questions.length));
        }
        quiz = { mode, questions, index: 0, correct: 0, typeCorrect: 0, typeQuestions: 0 };
        byId('start').textContent = 'Bắt đầu lại';
        byId('question').hidden = false;
        byId('summary').hidden = true;
        renderQuestion();
    });

    byId('answer-form').addEventListener('submit', event => {
        event.preventDefault();
        const answer = key(byId('answer').value);
        if (!answer) {
            setFeedback(byId('answer-status'), 'Hãy nhập từ tiếng Anh.', 'error');
            return;
        }
        const prompt = key(quiz.entry.meaning);
        const matches = vocabulary.entries.filter(entry =>
            key(entry.english) === answer && meaningKeys(entry.meaning).includes(prompt));
        if (matches.length) {
            finishTranslation(matches, false);
        } else {
            quiz.answerMissed = true;
            setFeedback(byId('answer-status'), 'Chưa đúng. Hãy thử lại.', 'error');
        }
    });
    byId('reveal').addEventListener('click', () => finishTranslation([quiz.entry], true));
    byId('type-form').addEventListener('submit', event => {
        event.preventDefault();
        if (quiz.acceptedTypes.some(label => key(label) === byId('part-of-speech').value)) {
            finishType(false);
        } else {
            quiz.typeMissed = true;
            setFeedback(byId('type-status'), 'Từ loại chưa đúng. Hãy chọn lại.', 'error');
        }
    });
    byId('reveal-type').addEventListener('click', () => finishType(true));
    byId('next-question').addEventListener('click', () => {
        quiz.index++;
        if (quiz.index < quiz.questions.length) {
            renderQuestion();
            return;
        }
        byId('question').hidden = true;
        byId('summary').hidden = false;
        byId('summary-score').textContent = `Dịch đúng ngay lần đầu ${quiz.correct} / ${quiz.questions.length} câu.`;
        byId('summary-types').hidden = !quiz.typeQuestions;
        byId('summary-types').textContent = `Chọn đúng từ loại ngay lần đầu ${quiz.typeCorrect} / ${quiz.typeQuestions} câu.`;
        byId('summary-title').focus();
    });

    resetVocabulary();
})();
