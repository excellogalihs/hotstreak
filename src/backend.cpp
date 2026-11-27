#include "backend.h"

#include <QVariantMap>

Backend::Backend(const QString &settingsPath, QObject *parent)
    : QObject(parent),
      m_settings(settingsPath.isEmpty() ? QSettings(QStringLiteral("HotStreak"), QStringLiteral("HotStreak"))
                                        : QSettings(settingsPath, QSettings::IniFormat)),
      m_roster(buildRoster()) {
    m_selectedCar = m_settings.value(QStringLiteral("garage/selected"), 0).toInt();
    if (m_selectedCar < 0 || m_selectedCar >= m_roster.size())
        m_selectedCar = 0;
}

QList<Backend::Spec> Backend::buildRoster() {
    // Fictional names and makes: the look is die-cast, the brands are our own.
    static const char *names[] = {
        "Blaze Runner", "Velocity GT", "Red Rocket", "Night Shift", "Track Demon",
        "Sunburst", "Cold Fusion", "Torque King", "Sky Hammer", "Street Shark",
        "Thunderbolt", "Liquid Lightning", "Nitro Falcon", "Gravel Grinder", "Cobalt Comet",
        "Diesel Dasher", "Phoenix Riser", "Turbo Turtle", "White Lightning", "Midnight Rider",
        "Carbon Cobra", "Solar Flare", "Gold Rush", "Ice Blade", "Ridge Runner",
        "Rocket Wagon", "Rally Raptor", "Vapor Trail", "Wild Thing", "Chrome Cyclone",
        "Dune Devil", "Power Surge", "Silver Streak", "Hot Rod Halo", "Quantum Leap",
        "Dirt Devil", "Aero Arrow", "Granite Gator", "Neon Ninja", "Super Sonic",
        "Vintage Viper", "Haulin' Hero", "Bulletproof", "Crimson Cheetah", "Rain Maker",
        "Track Titan", "Blue Barracuda", "Hyper Hound", "Magnum Force", "Final Lap"
    };
    static const char *series[] = {
        "Speed Kings", "Stunt Squad", "Off-Road", "Street Legends", "Future Force"
    };
    static const char *bodies[] = {
        "supercar", "muscle", "rally", "coupe", "formula",
        "pickup", "vintage", "buggy", "prototype", "van"
    };
    static const char *colors[] = {
        "#ff3b1f", "#ffb400", "#1e9bff", "#37d67a", "#ff5fa2", "#8a4dff",
        "#ff7a00", "#00d4d4", "#f2f2f2", "#212428", "#c0c6cc", "#d4a017"
    };
    static const char *accents[] = {
        "#FFD60A", "#FFFFFF", "#101418", "#FF3B1F", "#00D4D4", "#F5F5F5"
    };

    QList<Spec> roster;
    for (int i = 0; i < 50; ++i) {
        const QString body = QString::fromUtf8(bodies[i % 10]);
        int speed = 58 + (i % 7) * 3;
        int accel = 50 + ((i * 3) % 9) * 5;
        int grip = 48 + ((i * 7) % 9) * 5;
        int handling = 48 + ((i * 5) % 9) * 5;
        if (body == "supercar" || body == "prototype") { speed += 7; accel += 5; }
        if (body == "formula") { speed += 9; handling += 6; grip -= 4; }
        if (body == "buggy" || body == "pickup") { grip += 9; speed -= 5; }
        if (body == "van") { speed -= 6; handling -= 3; grip += 4; }

        roster.append({
            i,
            QString::fromUtf8(names[i]),
            QString::fromUtf8(series[i % 5]),
            body,
            QString::fromUtf8(colors[i % 12]),
            QString::fromUtf8(accents[(i / 2) % 6]),
            i + 1,
            qBound(45, speed, 100),
            qBound(40, accel, 100),
            qBound(40, grip, 100),
            qBound(40, handling, 100)
        });
    }
    return roster;
}

double Backend::bestLap(int id) const {
    const QVariant value = m_settings.value(QStringLiteral("best/%1").arg(id));
    return value.isValid() ? value.toDouble() : 0.0;
}

QVariantList Backend::cars() const {
    QVariantList list;
    for (const Spec &spec : m_roster) {
        QVariantMap car;
        car.insert(QStringLiteral("id"), spec.id);
        car.insert(QStringLiteral("name"), spec.name);
        car.insert(QStringLiteral("series"), spec.series);
        car.insert(QStringLiteral("body"), spec.body);
        car.insert(QStringLiteral("color"), spec.color);
        car.insert(QStringLiteral("accent"), spec.accent);
        car.insert(QStringLiteral("number"), spec.number);
        car.insert(QStringLiteral("speed"), spec.speed);
        car.insert(QStringLiteral("accel"), spec.accel);
        car.insert(QStringLiteral("grip"), spec.grip);
        car.insert(QStringLiteral("handling"), spec.handling);
        car.insert(QStringLiteral("best"), bestLap(spec.id));
        list.append(car);
    }
    return list;
}

QVariantMap Backend::car(int id) const {
    if (id < 0 || id >= m_roster.size())
        return {};
    const Spec &spec = m_roster[id];
    QVariantMap result;
    result.insert(QStringLiteral("id"), spec.id);
    result.insert(QStringLiteral("name"), spec.name);
    result.insert(QStringLiteral("series"), spec.series);
    result.insert(QStringLiteral("body"), spec.body);
    result.insert(QStringLiteral("color"), spec.color);
    result.insert(QStringLiteral("accent"), spec.accent);
    result.insert(QStringLiteral("number"), spec.number);
    result.insert(QStringLiteral("speed"), spec.speed);
    result.insert(QStringLiteral("accel"), spec.accel);
    result.insert(QStringLiteral("grip"), spec.grip);
    result.insert(QStringLiteral("handling"), spec.handling);
    result.insert(QStringLiteral("best"), bestLap(spec.id));
    return result;
}

void Backend::selectCar(int id) {
    if (id < 0 || id >= m_roster.size() || id == m_selectedCar)
        return;
    m_selectedCar = id;
    m_settings.setValue(QStringLiteral("garage/selected"), id);
    m_settings.sync();
    emit selectedCarChanged();
}

bool Backend::setBestLap(int id, double seconds) {
    if (id < 0 || id >= m_roster.size() || seconds <= 0)
        return false;
    const double previous = bestLap(id);
    if (previous > 0 && seconds >= previous)
        return false;
    m_settings.setValue(QStringLiteral("best/%1").arg(id), seconds);
    m_settings.sync();
    emit bestLapsChanged();
    return true;
}
