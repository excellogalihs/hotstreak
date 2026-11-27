#include "bridge.h"

Bridge::Bridge(QObject *parent) : QObject(parent) {}

void Bridge::initialize(QObject *backend, QObject *theme, QObject *translator) {
    m_backend = qobject_cast<Backend *>(backend);
    m_theme = qobject_cast<Theme *>(theme);
    m_translator = qobject_cast<Translator *>(translator);

    if (m_backend)
        connect(m_backend, &Backend::selectedCarChanged, this, &Bridge::selectedCarChanged);
    if (m_theme)
        connect(m_theme, &Theme::changed, this, [this] {
            emit accentChanged();
            emit changed();
        });
    if (m_translator)
        connect(m_translator, &Translator::changed, this, [this] {
            emit languageChanged();
            emit changed();
        });

    emit selectedCarChanged();
    emit accentChanged();
    emit languageChanged();
    emit changed();
}

QVariantList Bridge::cars() const {
    return m_backend ? m_backend->cars() : QVariantList();
}

int Bridge::selectedCar() const {
    return m_backend ? m_backend->selectedCar() : 0;
}

QString Bridge::accent() const {
    return m_theme ? m_theme->accent() : QStringLiteral("#FFD60A");
}

QString Bridge::language() const {
    return m_translator ? m_translator->language() : QStringLiteral("en");
}

QString Bridge::tr(const QString &sourceText) const {
    return m_translator ? m_translator->tr(sourceText) : sourceText;
}

QStringList Bridge::translateMany(const QStringList &sources) const {
    QStringList translated;
    translated.reserve(sources.size());
    for (const QString &source : sources)
        translated.append(tr(source));
    return translated;
}

void Bridge::selectCar(int id) {
    if (m_backend)
        m_backend->selectCar(id);
}

bool Bridge::setBestLap(int id, double seconds) {
    return m_backend ? m_backend->setBestLap(id, seconds) : false;
}
