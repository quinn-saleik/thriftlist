"""python3 -m unittest scripts/test_refresh.py"""
import sys, os, unittest
sys.path.insert(0, os.path.dirname(__file__))
from refresh import is_dropoff, give_fields, parse_osm_hours, parse_schema_hours, parse_google_hours, format_week, clean_phone, similar


class T(unittest.TestCase):
    def test_osm(self):
        self.assertEqual(format_week(parse_osm_hours("Mo-Sa 09:00-20:00; Su 10:00-18:00")), "Mon-Sat 9am-8pm; Sun 10am-6pm")
        self.assertEqual(format_week(parse_osm_hours("Tu-Sa 10:00-17:30; Su,Mo off")), "Tue-Sat 10am-5:30pm")
        self.assertIsNone(parse_osm_hours("Mo-Fr 09:00-12:00,13:00-17:00"))  # split shifts: skip, not guess

    def test_schema(self):
        spec = {"openingHoursSpecification": [
            {"dayOfWeek": ["https://schema.org/Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], "opens": "10:00", "closes": "18:00"},
            {"dayOfWeek": "Saturday", "opens": "10:00:00", "closes": "17:00:00"}]}
        self.assertEqual(format_week(parse_schema_hours(spec)), "Mon-Fri 10am-6pm; Sat 10am-5pm")
        self.assertEqual(format_week(parse_schema_hours({"openingHours": ["Mo-Sa 09:00-21:00"]})), "Mon-Sat 9am-9pm")

    def test_google(self):
        periods = [{"open": {"day": d, "hour": 9, "minute": 0}, "close": {"day": d, "hour": 20, "minute": 0}} for d in range(1, 7)]
        periods.append({"open": {"day": 0, "hour": 12, "minute": 0}, "close": {"day": 0, "hour": 18, "minute": 0}})
        self.assertEqual(format_week(parse_google_hours({"periods": periods})), "Mon-Sat 9am-8pm; Sun 12pm-6pm")

    def test_misc(self):
        self.assertEqual(clean_phone("+1 (615) 555-0100"), "615-555-0100")
        self.assertGreater(similar("Goodwill (Bellevue)", "Goodwill"), 0.9)
        self.assertLess(similar("Black Shag Vintage", "Goodwill"), 0.5)

    def test_dropoffs(self):
        self.assertTrue(is_dropoff("Goodwill Donation Express"))
        self.assertFalse(is_dropoff("Hip Zipper"))
        g = give_fields("Goodwill Donation Express", None, True)
        self.assertEqual(g["org_type"], "national_nonprofit")
        self.assertEqual(give_fields("Hands On Thrift", "charity", False)["org_type"], "local_nonprofit")
        self.assertEqual(give_fields("Black Shag Vintage", "second_hand", False), {})


if __name__ == "__main__":
    unittest.main()
