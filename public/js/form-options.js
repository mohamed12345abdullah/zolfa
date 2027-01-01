(function () {
    let optionsPromise;

    const load = () => {
        if (!optionsPromise) {
            optionsPromise = fetch('/api/form-options')
                .then(async (response) => {
                    const data = await response.json();
                    if (!response.ok || !data.success) {
                        throw new Error(data.message || 'تعذر تحميل خيارات الاستمارة');
                    }
                    return data;
                })
                .catch((error) => {
                    optionsPromise = null;
                    throw error;
                });
        }
        return optionsPromise;
    };

    const fillSelect = (select, values, placeholder) => {
        if (!select) return;
        select.replaceChildren();

        const emptyOption = document.createElement('option');
        emptyOption.value = '';
        emptyOption.textContent = placeholder;
        select.appendChild(emptyOption);

        values.forEach((value) => {
            const option = document.createElement('option');
            option.value = value;
            option.textContent = value;
            select.appendChild(option);
        });
    };

    const populateProfileFields = async (profileModel) => {
        const options = await load();
        const nationalities = profileModel === 'Male'
            ? options.maleNationalities
            : options.femaleNationalities;
        if (!Array.isArray(nationalities)) {
            throw new Error('تعذر تحميل قائمة الجنسية المناسبة');
        }

        fillSelect(
            document.getElementById('nationality'),
            nationalities,
            profileModel === 'Male' ? '— اختر الجنسية —' : '— اختاري الجنسية —'
        );
        fillSelect(
            document.getElementById('city'),
            options.cities,
            '— اختاري المدينة —'
        );
        return options;
    };

    window.ZolfaFormOptions = { load, fillSelect, populateProfileFields };
})();
