import unittest
from santander import money_after_label, summary


class BankLabelsTest(unittest.TestCase):
    def test_pending_is_not_statement_total(self):
        data = summary('Monto total facturado\n$ 2.073.264', '6172', 'CLP')
        self.assertEqual(data['statementTotal'], 2073264)
        self.assertIsNone(data['outstanding'])

    def test_explicit_zero_is_a_paid_bill(self):
        data = summary('Facturado pendiente\n$ 0\nPago mínimo: $ 0', '6172', 'CLP')
        self.assertEqual(data['outstanding'], 0)
        self.assertEqual(data['minimumPayment'], 0)
        self.assertEqual(summary('Facturado pendiente\n$\n1.302.047', '6172', 'CLP')['outstanding'], 1302047)

    def test_conflicting_carousel_labels_remain_unverified(self):
        value = 'Facturado pendiente\n$ 100.000\nFacturado pendiente\n$ 200.000'
        self.assertIsNone(money_after_label(value, ['Facturado pendiente']))

    def test_decimal_usd_and_unrelated_amount_are_not_confused(self):
        self.assertEqual(money_after_label('Facturado pendiente\nUS$ 1.234,56', ['Facturado pendiente']), 1234.56)
        self.assertIsNone(money_after_label('Facturado pendiente\nVer detalles\n$ 50.000', ['Facturado pendiente']))


if __name__ == '__main__':
    unittest.main()
