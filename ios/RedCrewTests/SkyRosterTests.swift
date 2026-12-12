import XCTest
@testable import RedCrew

final class METARParserTests: XCTestCase {
    func testICAOVisibilityAndCeiling() {
        let d = METARParser.decode("EIDW 121230Z 19018G28KT 6000 -RA BKN012 OVC025 11/09 Q1004")
        XCTAssertEqual(d.windDirection, 190)
        XCTAssertEqual(d.windSpeedKt, 18)
        XCTAssertEqual(d.gustKt, 28)
        XCTAssertEqual(d.ceilingFt, 1200)
        XCTAssertEqual(d.temperatureC, 11)
        XCTAssertEqual(d.qnh, "1004 hPa")
        XCTAssertEqual(d.category, .mvfr)
    }

    func testUSFractionalVisibility() {
        let d = METARParser.decode("KBOS 121254Z 04012KT 1 1/2SM BR OVC008 M01/M02 A2992")
        XCTAssertEqual(d.visibilitySM ?? 0, 1.5, accuracy: 0.01)
        XCTAssertEqual(d.ceilingFt, 800)
        XCTAssertEqual(d.temperatureC, -1)
        XCTAssertEqual(d.qnh, "29.92 inHg")
        XCTAssertEqual(d.category, .ifr)
    }

    func testFogIsLIFR() {
        XCTAssertEqual(METARParser.decode("EGLL 121230Z 00000KT 0400 FG VV002 03/03 Q1027").category, .lifr)
    }

    func testCAVOKIsVFR() {
        let d = METARParser.decode("LEMD 121230Z 31008KT CAVOK 14/02 Q1021")
        XCTAssertTrue(d.isCAVOK)
        XCTAssertEqual(d.category, .vfr)
    }

    func testTrendGroupsAreIgnored() {
        let d = METARParser.decode("EHAM 121225Z 24010KT 9999 SCT040 10/05 Q1015 TEMPO 3000 SHRA BKN008")
        XCTAssertNil(d.ceilingFt)
        XCTAssertEqual(d.category, .vfr)
    }
}

final class RosterDiffTests: XCTestCase {
    private func roster(seed: String = "12345") -> [Duty] {
        let cal = Fmt.utcCal
        let start = cal.startOfDay(for: .now)
        return MockRosterProvider.generate(seed: seed, from: start, to: cal.date(byAdding: .day, value: 40, to: start)!)
    }

    func testGenerationIsDeterministic() {
        XCTAssertEqual(roster(), roster())
        XCTAssertNotEqual(roster(seed: "a"), roster(seed: "b"))
    }

    func testOneDutyPerDay() {
        let r = roster()
        XCTAssertEqual(Set(r.map(\.id)).count, r.count)
    }

    func testIdenticalRostersHaveNoChanges() {
        XCTAssertTrue(RosterStore.diff(old: roster(), new: roster()).isEmpty)
    }

    func testMutationIsDetected() {
        let old = roster()
        var new = old
        var found = false
        for rev in 1...10 where !found {
            MockRosterProvider.mutate(&new, revision: rev)
            found = !RosterStore.diff(old: old, new: new).isEmpty
        }
        XCTAssertTrue(found)
    }

    func testCheckInIsNotAChange() {
        let old = roster()
        var new = old
        new[0].checkedIn = true
        XCTAssertTrue(RosterStore.diff(old: old, new: new).isEmpty)
    }
}
