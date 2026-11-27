#include <QDir>
#include <QFile>
#include <QSet>
#include <QTemporaryDir>
#include <QVariantMap>
#include <QtTest>

#include "backend.h"
#include "theme.h"
#include "translator.h"

class HotStreakTests : public QObject {
    Q_OBJECT

private slots:
    void garageHasFiftyUniqueCars()
    {
        QTemporaryDir dir;
        Backend backend(dir.filePath("settings.ini"));
        const QVariantList cars = backend.cars();
        QCOMPARE(cars.size(), 50);

        QSet<int> ids;
        QSet<QString> names;
        for (const QVariant &entry : cars) {
            const QVariantMap car = entry.toMap();
            ids.insert(car.value("id").toInt());
            names.insert(car.value("name").toString());
            QVERIFY(!car.value("color").toString().isEmpty());
            QVERIFY(car.value("speed").toInt() >= 40);
            QVERIFY(car.value("speed").toInt() <= 100);
            QVERIFY(car.value("best").toDouble() >= 0);
        }
        QCOMPARE(ids.size(), 50);
        QCOMPARE(names.size(), 50);
    }

    void selectionPersists()
    {
        QTemporaryDir dir;
        const QString path = dir.filePath("settings.ini");
        {
            Backend backend(path);
            QCOMPARE(backend.selectedCar(), 0);
            backend.selectCar(23);
            QCOMPARE(backend.selectedCar(), 23);
        }
        Backend reopened(path);
        QCOMPARE(reopened.selectedCar(), 23);
        QCOMPARE(reopened.car(23).value("name").toString(), QString("Ice Blade"));
        QCOMPARE(reopened.car(99), QVariantMap());
    }

    void bestLapOnlyImproves()
    {
        QTemporaryDir dir;
        const QString path = dir.filePath("settings.ini");
        Backend backend(path);
        QVERIFY(backend.setBestLap(4, 62.5));
        QVERIFY(!backend.setBestLap(4, 70.0));
        QVERIFY(backend.setBestLap(4, 58.25));
        QVERIFY(!backend.setBestLap(4, 58.25));
        QVERIFY(!backend.setBestLap(4, 0));
        QCOMPARE(backend.car(4).value("best").toDouble(), 58.25);

        Backend reopened(path);
        QCOMPARE(reopened.car(4).value("best").toDouble(), 58.25);
    }

    void themeFallsBackAndReadsAccent()
    {
        QTemporaryDir dir;
        Theme fallback(dir.path());
        QCOMPARE(fallback.accent(), QString("#FFD60A"));
        QCOMPARE(fallback.accentForeground(), QString("black"));

        QDir(dir.path()).mkpath("theme");
        QVERIFY(write(dir.path() + "/theme/colors.toml", "accent = \"#112233\"\n"));
        Theme themed(dir.path());
        QCOMPARE(themed.accent(), QString("#112233"));
        QCOMPARE(themed.accentForeground(), QString("white"));
    }

    void translatorFollowsLanguageAndExposesTr()
    {
        QTemporaryDir dir;
        Translator fallback(dir.path() + "/language", dir.path());
        QCOMPARE(fallback.language(), QString("en"));
        QVERIFY(fallback.tr(QStringLiteral("Start race")).isEmpty() == false);
        QCOMPARE(fallback.tr(QStringLiteral("Start race")), QString("Start race"));

        QVERIFY(write(dir.path() + "/language", "da\n"));
        QVERIFY(write(dir.path() + "/da.json", R"({"Start race": "Start løb"})"));
        Translator danish(dir.path() + "/language", dir.path());
        QCOMPARE(danish.language(), QString("da"));
        QCOMPARE(danish.tr(QStringLiteral("Start race")), QString("Start løb"));
        QCOMPARE(Translator::pluralCategory("ja", 1), QString("other"));
    }

private:
    static bool write(const QString &path, const QByteArray &contents)
    {
        QFile file(path);
        return file.open(QIODevice::WriteOnly) && file.write(contents) == contents.size();
    }
};

QTEST_MAIN(HotStreakTests)
#include "hotstreak_tests.moc"
